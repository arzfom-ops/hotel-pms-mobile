import { addDays, todayInTz } from "./format";
import { createDemoDataset } from "./demo-data";
import { isSupabaseConfigured, createSupabaseServerClient } from "./supabase/server";
import {
  buildDashboard,
  buildFinance,
  buildFolio,
  buildReport,
  buildRoomsData,
  buildSettings,
} from "./selectors";
import type {
  DailyAri,
  DashboardData,
  Dataset,
  FinanceData,
  FolioCharge,
  FolioData,
  Guest,
  HousekeepingLog,
  OtaReceivable,
  Payment,
  Property,
  RatePlan,
  ReportData,
  ReportModule,
  Reservation,
  Role,
  Room,
  RoomType,
  RoomsData,
  SettingsData,
  Shift,
  StaffMember,
} from "./types";
import type { Viewer } from "./auth";

let demoCache: { day: string; dataset: Dataset } | null = null;

function demoDataset(): Dataset {
  const property = createDemoDataset().property;
  const day = todayInTz(property.timezone);
  if (!demoCache || demoCache.day !== day) {
    demoCache = { day, dataset: createDemoDataset() };
  }
  return demoCache.dataset;
}

async function loadDataset(viewer: Viewer): Promise<Dataset> {
  if (viewer.isDemo || !isSupabaseConfigured()) return demoDataset();

  const supabase = await createSupabaseServerClient();
  const today = todayInTz(viewer.property.timezone);
  const from = addDays(today, -180);
  const to = addDays(today, 120);

  const propertyId = viewer.property.id;
  const results = await Promise.all([
    supabase.from("roles").select("*").eq("property_id", propertyId).order("created_at"),
    supabase.from("staff").select("*").eq("property_id", propertyId).order("created_at"),
    supabase.from("room_types").select("*").eq("property_id", propertyId).order("name"),
    supabase.from("rooms").select("*").eq("property_id", propertyId).order("room_number"),
    supabase.from("rate_plans").select("*").eq("property_id", propertyId).order("name"),
    supabase.from("guests").select("*").eq("property_id", propertyId).limit(1000),
    supabase
      .from("reservations")
      .select("*")
      .eq("property_id", propertyId)
      .gte("check_in", from)
      .lte("check_in", to)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase
      .from("folio_charges")
      .select("*")
      .eq("property_id", propertyId)
      .gte("created_at", `${from}T00:00:00`)
      .order("created_at", { ascending: false })
      .limit(5000),
    supabase
      .from("payments")
      .select("*")
      .eq("property_id", propertyId)
      .gte("created_at", `${from}T00:00:00`)
      .order("created_at", { ascending: false })
      .limit(5000),
    supabase.from("shifts").select("*").eq("property_id", propertyId).order("opened_at", { ascending: false }).limit(120),
    supabase.from("ota_receivables").select("*").eq("property_id", propertyId).order("created_at", { ascending: false }).limit(500),
    supabase
      .from("housekeeping_logs")
      .select("*")
      .eq("property_id", propertyId)
      .gte("started_at", `${from}T00:00:00`)
      .order("started_at", { ascending: false })
      .limit(1000),
    supabase.from("daily_ari").select("*").eq("property_id", propertyId).gte("date", today).lte("date", addDays(today, 90)).limit(3000),
  ]);

  const firstError = results.find((result) => result.error)?.error;
  if (firstError) throw new Error(`Unable to load property data: ${firstError.message}`);

  const rows = <T,>(index: number): T[] => (results[index].data ?? []) as unknown as T[];

  return {
    property: viewer.property,
    roles: rows<Role>(0),
    staff: rows<StaffMember>(1),
    currentStaff: viewer.staff,
    roomTypes: rows<RoomType>(2),
    rooms: rows<Room>(3),
    ratePlans: rows<RatePlan>(4),
    guests: rows<Guest>(5),
    reservations: rows<Reservation>(6),
    charges: rows<FolioCharge>(7),
    payments: rows<Payment>(8),
    shifts: rows<Shift>(9),
    receivables: rows<OtaReceivable>(10),
    housekeeping: rows<HousekeepingLog>(11),
    ari: rows<DailyAri>(12),
  };
}

export async function getDashboard(viewer: Viewer): Promise<DashboardData> {
  const dataset = await loadDataset(viewer);
  return buildDashboard(dataset, todayInTz(dataset.property.timezone));
}

export async function getRooms(viewer: Viewer): Promise<RoomsData> {
  const dataset = await loadDataset(viewer);
  return buildRoomsData(dataset, todayInTz(dataset.property.timezone));
}

export async function getFolio(viewer: Viewer, reservationId: string): Promise<FolioData | null> {
  const dataset = await loadDataset(viewer);
  return buildFolio(dataset, reservationId);
}

export async function getFinance(viewer: Viewer): Promise<FinanceData> {
  const dataset = await loadDataset(viewer);
  return buildFinance(dataset, viewer.permissions);
}

export async function getSettings(viewer: Viewer): Promise<SettingsData> {
  const dataset = await loadDataset(viewer);
  return buildSettings(dataset);
}

export async function getReport(
  viewer: Viewer,
  module: ReportModule,
  from: string,
  to: string,
): Promise<ReportData> {
  const dataset = await loadDataset(viewer);
  return buildReport(dataset, module, from, to);
}

export async function getProperty(viewer: Viewer): Promise<Property> {
  const dataset = await loadDataset(viewer);
  return dataset.property;
}
