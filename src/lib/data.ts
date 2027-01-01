import { cache } from "react";
import { addDays, todayInTz } from "./format";
import { createDemoDataset } from "./demo-data";
import { fallbackMarketSegments } from "./segments";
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
  AddonItem,
  DailyAri,
  DashboardData,
  Dataset,
  FinanceData,
  FolioCharge,
  FolioData,
  Guest,
  HousekeepingLog,
  MarketSegment,
  MealPlan,
  NightAudit,
  OtaReceivable,
  Payment,
  Property,
  RatePlan,
  ReportData,
  ReportModule,
  Reservation,
  ReservationChangeLog,
  Role,
  Room,
  RoomMove,
  RoomType,
  RoomsData,
  SettingsData,
  Shift,
  ShiftCashReference,
  ShiftReport,
  ShiftReportTransaction,
  StaffMember,
} from "./types";
import type { DashboardFilters } from "./selectors";
import type { Viewer } from "./auth";
import { buildShiftCashReference, buildShiftReport, paymentMethodLabel } from "./shift";
import type { ShiftQuickAccess } from "./shift";

let demoCache: { day: string; dataset: Dataset } | null = null;

// Explicit projections keep heavy tables off the wire: internal columns
// (created_by, received_by) and any future DB columns are skipped.
const RESERVATION_COLUMNS = [
  "id",
  "property_id",
  "code",
  "guest_id",
  "room_id",
  "room_type_id",
  "rate_plan_id",
  "rate_plan_code",
  "meal_plan_id",
  "meal_plan_code",
  "breakfast_pax",
  "breakfast_rate_per_pax",
  "breakfast_allocation",
  "check_in",
  "check_out",
  "nights",
  "adults",
  "children",
  "source",
  "ota_name",
  "status",
  "guarantee_type",
  "segment",
  "room_rate",
  "room_total",
  "nightly_rates",
  "service_charge",
  "pb1",
  "total_amount",
  "deposit_amount",
  "notes",
  "external_ref",
  "checked_in_at",
  "checked_out_at",
  "force_checkout_reason",
  "force_checked_out_by",
  "force_checked_out_at",
  "signature_path",
  "signed_at",
  "signature_reused_from",
  "signature_verified_by",
  "created_at",
].join(", ");

const FOLIO_CHARGE_COLUMNS =
  "id, property_id, reservation_id, category, description, quantity, unit_price, amount, tax_amount, folio_window, business_date, is_room_night_charge, is_voided, voided_at, voided_by, void_reason, rebate_of_charge_id, is_rebate, created_at";

const PAYMENT_COLUMNS =
  "id, property_id, reservation_id, shift_id, method, amount, reference, notes, folio_window, business_date, created_at";

const HOUSEKEEPING_LOG_COLUMNS =
  "id, property_id, room_id, staff_id, started_at, completed_at, duration_minutes, notes";

function demoDataset(): Dataset {
  const property = createDemoDataset().property;
  const day = todayInTz(property.timezone);
  if (!demoCache || demoCache.day !== day) {
    demoCache = { day, dataset: createDemoDataset() };
  }
  return demoCache.dataset;
}

const loadDataset = cache(async (viewer: Viewer): Promise<Dataset> => {
  if (viewer.isDemo || !isSupabaseConfigured()) return demoDataset();

  const supabase = await createSupabaseServerClient();
  const today = todayInTz(viewer.property.timezone);
  const from = addDays(today, -180);
  // Advance bookings ("Semua Mendatang") reach a full year ahead.
  const to = addDays(today, 365);

  const propertyId = viewer.property.id;
  const [results, marketSegmentResult] = await Promise.all([
    Promise.all([
      supabase.from("roles").select("*").eq("property_id", propertyId).order("created_at"),
      supabase.from("staff").select("*").eq("property_id", propertyId).order("created_at"),
      supabase.from("room_types").select("*").eq("property_id", propertyId).order("name"),
      supabase.from("rooms").select("*").eq("property_id", propertyId).order("room_number"),
      supabase.from("rate_plans").select("*").eq("property_id", propertyId).order("name"),
      supabase.from("guests").select("*").eq("property_id", propertyId).limit(1000),
      supabase
        .from("reservations")
        .select(RESERVATION_COLUMNS)
        .eq("property_id", propertyId)
        .gte("check_in", from)
        .lte("check_in", to)
        .order("created_at", { ascending: false })
        .limit(1000),
      supabase
        .from("folio_charges")
        .select(FOLIO_CHARGE_COLUMNS)
        .eq("property_id", propertyId)
        .gte("created_at", `${from}T00:00:00`)
        .order("created_at", { ascending: false })
        .limit(5000),
      supabase
        .from("payments")
        .select(PAYMENT_COLUMNS)
        .eq("property_id", propertyId)
        .gte("created_at", `${from}T00:00:00`)
        .order("created_at", { ascending: false })
        .limit(5000),
      supabase.from("shifts").select("*").eq("property_id", propertyId).order("opened_at", { ascending: false }).limit(120),
      supabase.from("ota_receivables").select("*").eq("property_id", propertyId).order("created_at", { ascending: false }).limit(500),
      supabase
        .from("housekeeping_logs")
        .select(HOUSEKEEPING_LOG_COLUMNS)
        .eq("property_id", propertyId)
        .gte("started_at", `${from}T00:00:00`)
        .order("started_at", { ascending: false })
        .limit(1000),
      supabase.from("daily_ari").select("*").eq("property_id", propertyId).gte("date", today).lte("date", addDays(today, 90)).limit(3000),
      supabase.from("meal_plans").select("*").eq("property_id", propertyId).order("code"),
      supabase.from("addon_items").select("*").eq("property_id", propertyId).order("name"),
      supabase
        .from("night_audits")
        .select("*")
        .eq("property_id", propertyId)
        .order("business_date", { ascending: false })
        .limit(60),
    ]),
    // v1.14 segment master data. A database that has not applied 0023 yet keeps
    // working through the properties.active_segments fallback.
    supabase
      .from("market_segments")
      .select("id, property_id, code, label, hint, allow_zero_rate, is_active, is_default, sort_order")
      .eq("property_id", propertyId)
      .order("sort_order"),
  ]);

  const firstError = results.find((result) => result.error)?.error;
  if (firstError) throw new Error(`Unable to load property data: ${firstError.message}`);

  const rows = <T,>(index: number): T[] => (results[index].data ?? []) as unknown as T[];

  const marketSegments = marketSegmentResult.error
    ? fallbackMarketSegments(viewer.property)
    : (marketSegmentResult.data as unknown as MarketSegment[]);

  return {
    property: viewer.property,
    marketSegments,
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
    mealPlans: rows<MealPlan>(13),
    addonItems: rows<AddonItem>(14),
    nightAudits: rows<NightAudit>(15),
  };
});

function businessDateOf(dataset: Dataset): string {
  return dataset.property.current_business_date || todayInTz(dataset.property.timezone);
}

export async function getDashboard(
  viewer: Viewer,
  filters?: DashboardFilters,
): Promise<DashboardData> {
  const dataset = await loadDataset(viewer);
  return buildDashboard(dataset, businessDateOf(dataset), filters);
}

export async function getRooms(viewer: Viewer): Promise<RoomsData> {
  const dataset = await loadDataset(viewer);
  return buildRoomsData(dataset, businessDateOf(dataset));
}

export async function getFolio(viewer: Viewer, reservationId: string): Promise<FolioData | null> {
  const dataset = await loadDataset(viewer);
  if (!isSupabaseConfigured()) return buildFolio(dataset, reservationId);

  const supabase = await createSupabaseServerClient();
  const [moves, logs] = await Promise.all([
    supabase
      .from("room_moves")
      .select("*")
      .eq("property_id", dataset.property.id)
      .eq("reservation_id", reservationId)
      .order("created_at", { ascending: false }),
    supabase
      .from("reservation_change_logs")
      .select("*")
      .eq("property_id", dataset.property.id)
      .eq("reservation_id", reservationId)
      .order("created_at", { ascending: false }),
  ]);

  return buildFolio(
    {
      ...dataset,
      roomMoves: moves.error ? dataset.roomMoves : (moves.data as RoomMove[]),
      changeLogs: logs.error ? dataset.changeLogs : (logs.data as ReservationChangeLog[]),
    },
    reservationId,
  );
}

export async function getFinance(viewer: Viewer): Promise<FinanceData> {
  const dataset = await loadDataset(viewer);
  return buildFinance(dataset, viewer.permissions);
}

export async function getShiftQuickAccess(viewer: Viewer): Promise<ShiftQuickAccess> {
  if (viewer.isDemo || !isSupabaseConfigured()) {
    const dataset = demoDataset();
    const activeShift = dataset.shifts.find((shift) => shift.status === "OPEN") ?? null;
    const opener = activeShift?.opened_by
      ? dataset.staff.find((member) => member.id === activeShift.opened_by)
      : undefined;
    return {
      activeShift,
      cashierName: opener?.full_name ?? dataset.currentStaff.full_name,
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("shifts")
    .select("*")
    .eq("property_id", viewer.property.id)
    .eq("status", "OPEN")
    .order("opened_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const activeShift = (data as Shift | null) ?? null;
  let cashierName = viewer.staff.full_name;
  if (activeShift?.opened_by && activeShift.opened_by !== viewer.staff.id) {
    const { data: opener } = await supabase
      .from("staff")
      .select("full_name")
      .eq("id", activeShift.opened_by)
      .maybeSingle();
    if (opener?.full_name) cashierName = opener.full_name as string;
  }
  return { activeShift, cashierName };
}

// Lightweight read used by the close-shift sheet opened from the header badge,
// where the full finance dataset is not loaded.
export async function getShiftCashReference(
  viewer: Viewer,
  shiftId?: string,
): Promise<ShiftCashReference | null> {
  if (viewer.isDemo || !isSupabaseConfigured()) {
    const dataset = demoDataset();
    const shift = dataset.shifts.find(
      (item) => item.status === "OPEN" && (!shiftId || item.id === shiftId),
    );
    if (!shift) return null;
    return buildShiftCashReference(
      shift,
      dataset.payments.filter((payment) => payment.shift_id === shift.id),
    );
  }

  const supabase = await createSupabaseServerClient();
  const base = supabase
    .from("shifts")
    .select("id, cash_float, opening_cash")
    .eq("property_id", viewer.property.id)
    .eq("status", "OPEN");
  const { data: shift } = shiftId
    ? await base.eq("id", shiftId).maybeSingle()
    : await base.order("opened_at", { ascending: false }).limit(1).maybeSingle();
  if (!shift) return null;

  const { data: payments } = await supabase
    .from("payments")
    .select("method, amount")
    .eq("property_id", viewer.property.id)
    .eq("shift_id", shift.id);

  return buildShiftCashReference(
    shift as Pick<Shift, "id" | "cash_float" | "opening_cash">,
    (payments ?? []) as Pick<Payment, "method" | "amount">[],
  );
}

function shiftReportTransaction(
  payment: Payment,
  context: { bookingCode?: string | null; roomNumber?: string | null; guestName?: string | null },
): ShiftReportTransaction {
  const reference = [payment.reference, payment.notes].filter(Boolean).join(" • ");
  const createdAt =
    payment.created_at && !Number.isNaN(new Date(payment.created_at).getTime())
      ? payment.created_at
      : null;
  return {
    id: payment.id,
    createdAt,
    bookingCode: context.bookingCode || "—",
    roomNumber: context.roomNumber || "—",
    guestName: context.guestName || "Guest",
    method: payment.method,
    methodLabel: paymentMethodLabel(payment.method),
    reference: reference || "—",
    amount: Number(payment.amount) || 0,
  };
}

// Income Audit report: one shift, its drawer reconciliation, and every payment
// the cashier took during that shift (chronological, with guest context).
export async function getShiftReport(viewer: Viewer, shiftId: string): Promise<ShiftReport | null> {
  if (!shiftId) return null;

  if (viewer.isDemo || !isSupabaseConfigured()) {
    const dataset = demoDataset();
    const shift = dataset.shifts.find((item) => item.id === shiftId);
    if (!shift) return null;
    const cashierName = shift.opened_by
      ? dataset.staff.find((member) => member.id === shift.opened_by)?.full_name ??
        dataset.currentStaff.full_name
      : dataset.currentStaff.full_name;
    const transactions = dataset.payments
      .filter((payment) => payment.shift_id === shift.id)
      .map((payment) => {
        const reservation = payment.reservation_id
          ? dataset.reservations.find((item) => item.id === payment.reservation_id)
          : undefined;
        return shiftReportTransaction(payment, {
          bookingCode: reservation?.code,
          roomNumber: reservation?.room_id
            ? dataset.rooms.find((room) => room.id === reservation.room_id)?.room_number
            : null,
          guestName: reservation
            ? dataset.guests.find((guest) => guest.id === reservation.guest_id)?.full_name
            : null,
        });
      });
    return buildShiftReport({
      propertyName: dataset.property.name,
      propertyTimezone: dataset.property.timezone,
      shift,
      cashierName,
      transactions,
    });
  }

  const supabase = await createSupabaseServerClient();
  const { data: shiftRow } = await supabase
    .from("shifts")
    .select("*")
    .eq("id", shiftId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!shiftRow) return null;
  const shift = shiftRow as Shift;

  const { data: paymentRows } = await supabase
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("property_id", viewer.property.id)
    .eq("shift_id", shift.id)
    .order("created_at", { ascending: true });
  const payments = (paymentRows ?? []) as unknown as Payment[];

  let cashierName = viewer.staff.full_name;
  if (shift.opened_by && shift.opened_by !== viewer.staff.id) {
    const { data: cashier } = await supabase
      .from("staff")
      .select("full_name")
      .eq("id", shift.opened_by)
      .maybeSingle();
    if (cashier?.full_name) cashierName = cashier.full_name as string;
  }

  const reservationIds = [
    ...new Set(payments.map((payment) => payment.reservation_id).filter((id): id is string => Boolean(id))),
  ];
  const { data: reservationRows } = reservationIds.length
    ? await supabase.from("reservations").select("id, code, room_id, guest_id").in("id", reservationIds)
    : { data: [] as Pick<Reservation, "id" | "code" | "room_id" | "guest_id">[] };
  const reservations = (reservationRows ?? []) as Pick<
    Reservation,
    "id" | "code" | "room_id" | "guest_id"
  >[];

  const roomIds = [
    ...new Set(
      reservations.map((reservation) => reservation.room_id).filter((id): id is string => Boolean(id)),
    ),
  ];
  const guestIds = [
    ...new Set(
      reservations.map((reservation) => reservation.guest_id).filter((id): id is string => Boolean(id)),
    ),
  ];
  const [roomResult, guestResult] = await Promise.all([
    roomIds.length
      ? supabase.from("rooms").select("id, room_number").in("id", roomIds)
      : Promise.resolve({ data: [] as Pick<Room, "id" | "room_number">[] }),
    guestIds.length
      ? supabase.from("guests").select("id, full_name").in("id", guestIds)
      : Promise.resolve({ data: [] as Pick<Guest, "id" | "full_name">[] }),
  ]);
  const rooms = (roomResult.data ?? []) as Pick<Room, "id" | "room_number">[];
  const guests = (guestResult.data ?? []) as Pick<Guest, "id" | "full_name">[];

  const reservationsById = new Map(reservations.map((reservation) => [reservation.id, reservation]));
  const roomNumbers = new Map(rooms.map((room) => [room.id, room.room_number]));
  const guestNames = new Map(guests.map((guest) => [guest.id, guest.full_name]));

  const transactions = payments.map((payment) => {
    const reservation = payment.reservation_id ? reservationsById.get(payment.reservation_id) : undefined;
    return shiftReportTransaction(payment, {
      bookingCode: reservation?.code,
      roomNumber: reservation?.room_id ? roomNumbers.get(reservation.room_id) : null,
      guestName: reservation ? guestNames.get(reservation.guest_id) : null,
    });
  });

  return buildShiftReport({
    propertyName: viewer.property.name,
    propertyTimezone: viewer.property.timezone,
    shift,
    cashierName,
    transactions,
  });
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
  return viewer.property;
}
