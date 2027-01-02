"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addOnTax, computeChargesFromTotal } from "@/lib/charges";
import { getViewer } from "@/lib/auth";
import { createDemoDataset } from "@/lib/demo-data";
import { formatIDR, minutesInTz, nightsBetween, todayInTz } from "@/lib/format";
import { alignNightlyRates, parseNightlyRatesPayload, resolveNightlyPricing } from "@/lib/nightly";
import { balanceDueOf, chargesTotalOfRows, creditTotals } from "@/lib/folio";
import { saveGuestIdCard } from "@/lib/guest-id";
import { DEFAULT_BOOKING_SOURCE, isBookingSource } from "@/lib/booking-sources";
import { can } from "@/lib/permissions";
import { ZERO_RATE_SEGMENTS, activeSegmentsOf, defaultSegmentOf } from "@/lib/segments";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  AddonTaxBehavior,
  BookingSource,
  ChangeDiff,
  ChargeCategory,
  FolioWindow,
  GuestMatch,
  GuestSegment,
  GuestTitle,
  GuaranteeType,
  PaymentMethod,
  Reservation,
} from "@/lib/types";
import {
  actionContext,
  isIsoDate,
  randomCode,
  readNumber,
  readText,
  type ActionState,
} from "./_context";

const CATEGORIES: ChargeCategory[] = [
  "EXTRA_BED",
  "EARLY_CHECKOUT",
  "LATE_CHECKOUT",
  "FNB",
  "MINIBAR",
  "LAUNDRY",
  "OTHER",
];
function readFolioWindow(formData: FormData): FolioWindow {
  return readText(formData, "folioWindow") === "B" ? "B" : "A";
}

const FOLIO_WINDOW_LABEL: Record<FolioWindow, string> = {
  A: "Folio Utama",
  B: "Folio Kedua",
};

function postingErrorMessage(message: string): string {
  return message.includes("POSTING_DATE_LOCKED")
    ? "POSTING_DATE_LOCKED: posting tanggal lalu atau shift terverifikasi tidak dapat diubah."
    : message;
}

type ServerSupabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

// Folio Utama/Kedua moves only flip folio_window, which the v1.9.3 triggers
// exempt from the posting-date and verified-shift locks. Check-out still locks
// the whole folio, so both move actions share this guard.
async function folioMoveBlockedReason(
  supabase: ServerSupabase,
  propertyId: string,
  reservationId: string | null,
): Promise<string | null> {
  if (!reservationId) return "Reservasi tidak ditemukan.";
  const { data } = await supabase
    .from("reservations")
    .select("status")
    .eq("id", reservationId)
    .eq("property_id", propertyId)
    .maybeSingle();
  if (!data) return "Reservasi tidak ditemukan.";
  if (data.status === "CHECKED_OUT") {
    return "Reservasi sudah check-out. Tagihan dan pembayaran tidak dapat dipindah antar folio.";
  }
  return null;
}

function folioMoveError(message: string): string {
  return message.includes("POSTING_DATE_LOCKED")
    ? "POSTING_DATE_LOCKED: pemindahan folio ditolak. Pastikan reservasi belum check-out dan hanya folio yang berubah."
    : message;
}

const METHODS: PaymentMethod[] = [
  "CASH",
  "TRANSFER",
  "QRIS",
  "EDC",
  "CITY_LEDGER",
  "OTA_COLLECT",
  "DEPOSIT",
  "DEPOSIT_REFUND",
];

const REFUND_METHODS: PaymentMethod[] = ["CASH", "TRANSFER", "QRIS", "EDC"];

const DEPOSIT_METHODS: PaymentMethod[] = ["CASH", "QRIS", "TRANSFER", "EDC"];
const TITLES: GuestTitle[] = ["Mr.", "Mrs.", "Ms."];
const SEGMENTS: GuestSegment[] = [
  "WALK_IN",
  "INDIVIDUAL",
  "CORPORATE",
  "GOVERNMENT",
  "OTA",
  "TRAVEL_AGENT",
  "VIP",
];
const GUARANTEE_TYPES: GuaranteeType[] = ["GUARANTEED", "SIX_PM_RELEASE", "TENTATIVE"];
const SIX_PM_CUTOFF_MINUTES = 18 * 60;

type RoomLookup = {
  id: string;
  room_number: string;
  status: string;
  room_type_id: string;
};

const sourcePrefix: Record<BookingSource, string> = {
  WALK_IN: "BKG-WI",
  PHONE_WA: "BKG-WA",
  EMAIL: "BKG-EM",
  WEBSITE: "BKG-WB",
  SOCIAL_MEDIA: "BKG-SM",
  SALES: "BKG-SL",
  TRAVEL_AGENT: "BKG-TA",
  OTA: "BKG-OTA",
};

function revalidateStay(reservationId?: string) {
  revalidatePath("/dashboard");
  revalidatePath("/rooms");
  revalidatePath("/finance");
  revalidatePath("/reports");
  if (reservationId) revalidatePath(`/reservations/${reservationId}`);
}

export async function createBooking(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const today = viewer.property.current_business_date || todayInTz(viewer.property.timezone);
  const intent = readText(formData, "intent") === "checkin" ? "checkin" : "save";

  const titleInput = readText(formData, "title") as GuestTitle;
  const title = TITLES.includes(titleInput) ? titleInput : "Mr.";
  const nationality = (readText(formData, "nationality") || "INA").toUpperCase().slice(0, 3);
  const guestName = readText(formData, "guestName");
  const phone = readText(formData, "phone");
  const email = readText(formData, "email");
  const idNumber = readText(formData, "idNumber");
  const address = readText(formData, "address");
  const linkedGuestId = readText(formData, "guestId");
  const roomId = readText(formData, "roomId");
  const roomTypeInput = readText(formData, "roomTypeId");
  const checkIn = readText(formData, "checkIn");
  const checkOut = readText(formData, "checkOut");
  const adults = Math.max(1, Math.round(readNumber(formData, "adults", 1)));
  const children = Math.max(0, Math.round(readNumber(formData, "children", 0)));
  const sourceInput = readText(formData, "source");
  const source: BookingSource = isBookingSource(sourceInput) ? sourceInput : DEFAULT_BOOKING_SOURCE;
  const segmentInput = readText(formData, "segment") as GuestSegment;
  const activeSegments = activeSegmentsOf(viewer.property);
  const segment =
    SEGMENTS.includes(segmentInput) && activeSegments.includes(segmentInput)
      ? segmentInput
      : defaultSegmentOf(viewer.property);
  const guaranteeInput = readText(formData, "guaranteeType") as GuaranteeType;
  const guaranteeType = GUARANTEE_TYPES.includes(guaranteeInput) ? guaranteeInput : "GUARANTEED";
  const depositMethodInput = readText(formData, "depositMethod") as PaymentMethod;
  const depositMethod = DEPOSIT_METHODS.includes(depositMethodInput) ? depositMethodInput : "CASH";
  const otaName = readText(formData, "otaName");
  const notes = readText(formData, "notes");
  const deposit = Math.max(0, readNumber(formData, "deposit", 0));

  if (!guestName) return { ok: false, message: "Nama tamu wajib diisi." };
  if (!isIsoDate(checkIn) || !isIsoDate(checkOut)) {
    return { ok: false, message: "Check-in dan check-out wajib diisi." };
  }
  if (checkOut <= checkIn) {
    return { ok: false, message: "Check-out harus setelah check-in." };
  }
  if (source === "OTA" && !otaName) {
    return { ok: false, message: "Nama OTA wajib diisi untuk booking OTA." };
  }

  // Room is optional: advance bookings may be saved without a physical room.
  let roomRow: RoomLookup | null = null;
  if (roomId) {
    const { data, error } = await supabase
      .from("rooms")
      .select("id, room_number, status, room_type_id")
      .eq("id", roomId)
      .eq("property_id", viewer.property.id)
      .maybeSingle();
    if (error || !data) return { ok: false, message: "Kamar tidak ditemukan." };
    roomRow = data as unknown as RoomLookup;
    if (roomRow && roomRow.status === "OUT_OF_ORDER") {
      return { ok: false, message: `Kamar ${roomRow.room_number} sedang out of order.` };
    }
  }

  const roomTypeId = roomRow?.room_type_id ?? roomTypeInput;
  if (!roomTypeId) return { ok: false, message: "Pilih kategori kamar." };

  const { data: roomTypeRow } = await supabase
    .from("room_types")
    .select("id, code, base_rate")
    .eq("id", roomTypeId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!roomTypeRow) return { ok: false, message: "Kategori kamar tidak ditemukan." };

  // Rate plans are property-scoped; a plan bound to a room type may only be
  // attached to a reservation of that same room type.
  const ratePlanInput = readText(formData, "ratePlanId");
  let ratePlanRow: { id: string; code: string } | null = null;
  if (ratePlanInput) {
    const { data: plan } = await supabase
      .from("rate_plans")
      .select("id, code, room_type_id, is_active")
      .eq("id", ratePlanInput)
      .eq("property_id", viewer.property.id)
      .maybeSingle();
    if (!plan) return { ok: false, message: "Rate plan tidak ditemukan untuk properti ini." };
    if (!plan.is_active) return { ok: false, message: "Rate plan sudah nonaktif." };
    if (plan.room_type_id && plan.room_type_id !== roomTypeId) {
      return { ok: false, message: "Rate plan tidak berlaku untuk kategori kamar ini." };
    }
    ratePlanRow = { id: plan.id as string, code: plan.code as string };
  }

  if (intent === "checkin") {
    if (!roomRow) {
      return { ok: false, message: "Check-in langsung membutuhkan nomor kamar." };
    }
    if (checkIn !== today) {
      return { ok: false, message: "Check-in langsung hanya untuk kedatangan hari ini." };
    }
    if (roomRow.status !== "CLEAN") {
      return { ok: false, message: `Kamar ${roomRow.room_number} belum CLEAN.` };
    }
  }

  if (roomRow) {
    const { data: overlapping } = await supabase
      .from("reservations")
      .select("id")
      .eq("property_id", viewer.property.id)
      .eq("room_id", roomRow.id)
      .in("status", ["CONFIRMED", "IN_HOUSE"])
      .lt("check_in", checkOut)
      .gt("check_out", checkIn)
      .limit(1);
    if (overlapping && overlapping.length > 0) {
      return { ok: false, message: `Kamar ${roomRow.room_number} sudah terisi pada tanggal tersebut.` };
    }
  }

  // A Rp 0 room rate is only legal for segments flagged `allow_zero_rate`
  // (complimentary / house use). Anything else keeps the v1.0 guard.
  const zeroRateAllowed = await segmentAllowsZeroRate(supabase, viewer.property.id, segment);
  const typedRate =
    readText(formData, "roomRate") === ""
      ? Number(roomTypeRow.base_rate)
      : readNumber(formData, "roomRate", 0);
  const baseRate =
    typedRate > 0 || zeroRateAllowed ? Math.max(typedRate, 0) : Number(roomTypeRow.base_rate);
  if (baseRate <= 0 && !zeroRateAllowed) {
    return { ok: false, message: "Tarif per malam harus lebih dari nol." };
  }

  const nights = nightsBetween(checkIn, checkOut);
  // Per-night pricing is authoritative when the desk sets different prices:
  // room_total becomes the sum of the nights, room_rate their average.
  const pricing = resolveNightlyPricing(
    alignNightlyRates(parseNightlyRatesPayload(readText(formData, "nightlyRates")), {
      checkIn,
      checkOut,
      nights,
      fallbackRate: baseRate,
    }),
    baseRate,
    nights,
  );
  const rate = pricing.roomRate;
  if (rate <= 0 && !zeroRateAllowed) {
    return { ok: false, message: "Tarif per malam harus lebih dari nol." };
  }

  const breakdown = computeChargesFromTotal(pricing.roomGross, {
    pb1Rate: Number(viewer.property.pb1_rate),
    serviceChargeEnabled: viewer.property.service_charge_enabled,
    serviceChargeRate: Number(viewer.property.service_charge_rate),
    taxMode: viewer.property.tax_mode,
  });

  const mealPlanId = readText(formData, "mealPlanId");
  const mealPlanColumns = "id, code, includes_breakfast, breakfast_rate_per_pax";
  let mealPlan = mealPlanId
    ? (
        await supabase
          .from("meal_plans")
          .select(mealPlanColumns)
          .eq("id", mealPlanId)
          .eq("property_id", viewer.property.id)
          .eq("is_active", true)
          .maybeSingle()
      ).data
    : null;
  if (!mealPlan) {
    mealPlan = (
      await supabase
        .from("meal_plans")
        .select(mealPlanColumns)
        .eq("property_id", viewer.property.id)
        .eq("is_default", true)
        .maybeSingle()
    ).data;
  }
  if (!mealPlan) {
    mealPlan = (
      await supabase
        .from("meal_plans")
        .select(mealPlanColumns)
        .eq("property_id", viewer.property.id)
        .eq("code", "RO")
        .maybeSingle()
    ).data;
  }

  // VHP inclusive split: breakfast is carved out of the package total, never
  // added on top, and only adults multiply the breakfast pax.
  const mealPlanCode = (mealPlan?.code as string | undefined) ?? "RO";
  const includesBreakfast = Boolean(mealPlan?.includes_breakfast);
  const breakfastPax = includesBreakfast ? adults : 0;
  const breakfastRatePerPax = includesBreakfast ? Number(mealPlan?.breakfast_rate_per_pax ?? 0) : 0;
  const breakfastAllocation = includesBreakfast
    ? Math.min(breakdown.total, Math.round(breakfastRatePerPax * adults * nights * 100) / 100)
    : 0;

  let guestId: string | null = null;
  if (linkedGuestId) {
    const { data: linked } = await supabase
      .from("guests")
      .select("id, id_number")
      .eq("id", linkedGuestId)
      .eq("property_id", viewer.property.id)
      .maybeSingle();
    guestId = linked?.id ?? null;
    // Receptionists often capture the KTP after the guest is already known.
    if (guestId && !linked?.id_number && idNumber) {
      await supabase
        .from("guests")
        .update({ id_number: idNumber })
        .eq("id", guestId)
        .eq("property_id", viewer.property.id);
    }
  }
  if (!guestId && phone) {
    const { data: existing } = await supabase
      .from("guests")
      .select("id")
      .eq("property_id", viewer.property.id)
      .eq("phone", phone)
      .maybeSingle();
    guestId = existing?.id ?? null;
  }
  if (!guestId && idNumber) {
    const { data: existing } = await supabase
      .from("guests")
      .select("id")
      .eq("property_id", viewer.property.id)
      .eq("id_number", idNumber)
      .maybeSingle();
    guestId = existing?.id ?? null;
  }
  if (guestId && address) {
    await supabase
      .from("guests")
      .update({ address })
      .eq("id", guestId)
      .eq("property_id", viewer.property.id);
  }
  if (!guestId) {
    const { data: guest, error: guestError } = await supabase
      .from("guests")
      .insert({
        property_id: viewer.property.id,
        title,
        nationality,
        full_name: guestName,
        phone: phone || null,
        email: email || null,
        id_number: idNumber || null,
        address: address || null,
      })
      .select("id")
      .single();
    if (guestError || !guest) {
      return { ok: false, message: guestError?.message ?? "Gagal menyimpan data tamu." };
    }
    guestId = guest.id;
  }

  // The scanned KTP travels with the form as a compressed JPEG data URL; it is
  // stored privately under the property folder once the guest row exists.
  const idCardData = readText(formData, "idCardData");
  if (idCardData && guestId) {
    const stored = await saveGuestIdCard(supabase, viewer.property.id, guestId, idCardData);
    if (!stored.ok) return { ok: false, message: stored.message };
  }

  const { data: reservation, error: reservationError } = await supabase
    .from("reservations")
    .insert({
      property_id: viewer.property.id,
      code: randomCode(sourcePrefix[source]),
      guest_id: guestId,
      room_id: roomRow?.id ?? null,
      room_type_id: roomTypeRow.id,
      rate_plan_id: ratePlanRow?.id ?? null,
      rate_plan_code: ratePlanRow?.code ?? null,
      meal_plan_id: (mealPlan?.id as string | undefined) ?? null,
      meal_plan_code: mealPlanCode,
      breakfast_pax: breakfastPax,
      breakfast_rate_per_pax: breakfastRatePerPax,
      breakfast_allocation: breakfastAllocation,
      check_in: checkIn,
      check_out: checkOut,
      nights,
      adults,
      children,
      source,
      ota_name: source === "OTA" ? otaName : null,
      // v1.9: check-in is only finalised after the guest signs. The booking is
      // created as CONFIRMED and the folio opens the signature gate.
      status: "CONFIRMED",
      guarantee_type: guaranteeType,
      segment,
      room_rate: rate,
      room_total: breakdown.roomTotal,
      nightly_rates: pricing.nightly,
      service_charge: breakdown.serviceCharge,
      pb1: breakdown.pb1,
      total_amount: breakdown.total,
      deposit_amount: deposit,
      notes: notes || null,
      checked_in_at: null,
      created_by: viewer.staff.id,
    })
    .select("*")
    .single();

  if (reservationError || !reservation) {
    return { ok: false, message: reservationError?.message ?? "Gagal membuat reservasi." };
  }

  // Room revenue is posted night-by-night by Night Audit. Only the upfront
  // deposit is recorded here, stamped with the current hotel business date.
  if (deposit > 0) {
    const { data: activeShift } = await supabase
      .from("shifts")
      .select("id")
      .eq("property_id", viewer.property.id)
      .eq("status", "OPEN")
      .maybeSingle();

    const { error: depositError } = await supabase.from("payments").insert({
      property_id: viewer.property.id,
      reservation_id: reservation.id,
      shift_id: activeShift?.id ?? null,
      method: depositMethod,
      amount: deposit,
      reference: `Deposit ${depositMethod} at booking`,
      folio_window: "A",
      business_date: today,
      received_by: viewer.staff.id,
    });
    if (depositError) {
      return { ok: false, message: `Reservasi dibuat tetapi deposit gagal: ${depositError.message}` };
    }
  }

  revalidateStay(reservation.id);
  redirect(
    `/reservations/${reservation.id}?created=1${intent === "checkin" ? "&checkin=1" : ""}`,
  );
}

export async function checkIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  if (!can(viewer.permissions, "fo.actions") && !can(viewer.permissions, "night_audit")) {
    return { ok: false, message: "Your role does not allow check-in." };
  }

  const reservationId = readText(formData, "reservationId");
  const { data: reservation } = await supabase
    .from("reservations")
    .select("*")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservation) return { ok: false, message: "Reservation not found." };
  if (reservation.status !== "CONFIRMED") {
    return { ok: false, message: "Only confirmed reservations can be checked in." };
  }
  if (!reservation.signature_path) {
    return {
      ok: false,
      message: "SIGNATURE_REQUIRED: Tanda tangan tamu wajib diisi sebelum Check-In.",
    };
  }
  const businessDate = viewer.property.current_business_date || todayInTz(viewer.property.timezone);
  if ((reservation.check_in as string) > businessDate) {
    return { ok: false, message: "Tanggal kedatangan belum tiba. Check-in hanya pada hari H." };
  }

  const { error } = await supabase
    .from("reservations")
    .update({ status: "IN_HOUSE", checked_in_at: new Date().toISOString() })
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  if (reservation.room_id) {
    await supabase
      .from("rooms")
      .update({ status: "OCCUPIED", ooo_reason: null })
      .eq("id", reservation.room_id)
      .eq("property_id", viewer.property.id);
  }

  revalidateStay(reservationId);
  return { ok: true, message: `Checked in ${reservation.code}.` };
}

export async function checkOut(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const reservationId = readText(formData, "reservationId");
  const { data: reservationRow } = await supabase
    .from("reservations")
    .select("*")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservationRow) return { ok: false, message: "Reservation not found." };
  const reservation = reservationRow as unknown as Reservation;

  if (reservation.status !== "IN_HOUSE") {
    return { ok: false, message: "Only in-house guests can be checked out." };
  }

  const [{ data: chargeRows }, { data: paymentRows }] = await Promise.all([
    supabase.from("folio_charges").select("amount, tax_amount, is_voided").eq("reservation_id", reservationId),
    supabase.from("payments").select("method, amount").eq("reservation_id", reservationId),
  ]);

  const chargesTotal = chargesTotalOfRows(chargeRows ?? []);
  const credits = creditTotals(paymentRows ?? []).credits;
  const balanceDue = balanceDueOf(chargesTotal, credits);

  if (balanceDue > 0) {
    return {
      ok: false,
      message: `Sisa tagihan ${formatIDR(balanceDue)} belum lunas. Lunasi Folio Utama & Folio Kedua, atau gunakan Force Check-Out (Tagihan Gantung).`,
    };
  }

  const { error } = await supabase
    .from("reservations")
    .update({ status: "CHECKED_OUT", checked_out_at: new Date().toISOString() })
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  if (reservation.room_id) {
    await supabase
      .from("rooms")
      .update({ status: "DIRTY" })
      .eq("id", reservation.room_id)
      .eq("property_id", viewer.property.id);
  }

  revalidateStay(reservationId);
  return { ok: true, message: `${reservation.code} checked out. Room flagged dirty for housekeeping.` };
}

export async function updateCheckOut(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const reservationId = readText(formData, "reservationId");
  const checkOut = readText(formData, "checkOut");
  const reason = readText(formData, "reason");
  if (!isIsoDate(checkOut)) return { ok: false, message: "Tanggal check-out tidak valid." };

  const { data: row } = await supabase
    .from("reservations")
    .select(
      "id, code, status, check_in, check_out, nights, room_id, room_rate, room_total, nightly_rates, service_charge, pb1, total_amount, breakfast_pax, breakfast_rate_per_pax, breakfast_allocation, meal_plan_code",
    )
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!row) return { ok: false, message: "Reservation not found." };
  if (row.status === "CHECKED_OUT" || row.status === "CANCELLED" || row.status === "NO_SHOW") {
    return { ok: false, message: "Tanggal menginap tidak dapat diubah untuk reservasi ini." };
  }
  if (checkOut <= (row.check_in as string)) {
    return { ok: false, message: "Check-out harus setelah check-in." };
  }

  // Extending the stay holds the physical room for the extra nights, so run the
  // same overlap guard as updateReservation() before touching the reservation.
  const oldCheckOut = row.check_out as string;
  if (checkOut > oldCheckOut && row.room_id) {
    const { data: extensionConflict } = await supabase
      .from("reservations")
      .select("id, code")
      .eq("property_id", viewer.property.id)
      .eq("room_id", row.room_id)
      .in("status", ["CONFIRMED", "IN_HOUSE"])
      .neq("id", reservationId)
      .lt("check_in", checkOut)
      .gt("check_out", oldCheckOut)
      .limit(1);
    if (extensionConflict && extensionConflict.length > 0) {
      return {
        ok: false,
        message: `Kamar sudah dibooking (${extensionConflict[0].code}) pada tanggal perpanjangan. Gunakan "Pindah Kamar" terlebih dahulu.`,
      };
    }
  }

  const nights = nightsBetween(row.check_in as string, checkOut);
  // New nights added by the extension are sold at the stored room_rate; the
  // nights that were already priced keep their own amount.
  const pricing = resolveNightlyPricing(
    alignNightlyRates(
      parseNightlyRatesPayload(row.nightly_rates),
      {
        checkIn: row.check_in as string,
        checkOut,
        nights,
        fallbackRate: Number(row.room_rate),
      },
    ),
    Number(row.room_rate),
    nights,
  );
  const breakdown = computeChargesFromTotal(pricing.roomGross, {
    pb1Rate: Number(viewer.property.pb1_rate),
    serviceChargeEnabled: viewer.property.service_charge_enabled,
    serviceChargeRate: Number(viewer.property.service_charge_rate),
    taxMode: viewer.property.tax_mode,
  });
  const breakfastPax = Number(row.breakfast_pax ?? 0);
  const breakfastAllocation =
    breakfastPax > 0
      ? Math.min(
          breakdown.total,
          Math.round(Number(row.breakfast_rate_per_pax ?? 0) * breakfastPax * nights * 100) / 100,
        )
      : 0;

  const { error } = await supabase
    .from("reservations")
    .update({
      check_out: checkOut,
      nights,
      room_rate: pricing.roomRate,
      room_total: breakdown.roomTotal,
      nightly_rates: pricing.nightly,
      service_charge: breakdown.serviceCharge,
      pb1: breakdown.pb1,
      total_amount: breakdown.total,
      breakfast_allocation: breakfastAllocation,
    })
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  const changes: ChangeDiff = {};
  if (checkOut !== oldCheckOut) changes.check_out = { old: oldCheckOut, new: checkOut };
  if (Number(row.nights) !== nights) changes.nights = { old: Number(row.nights), new: nights };
  if (Number(row.total_amount) !== breakdown.total) {
    changes.total_amount = { old: Number(row.total_amount), new: breakdown.total };
  }
  if (Number(row.breakfast_allocation) !== breakfastAllocation) {
    changes.breakfast_allocation = {
      old: Number(row.breakfast_allocation),
      new: breakfastAllocation,
    };
  }

  if (Object.keys(changes).length > 0) {
    const businessDate =
      viewer.property.current_business_date || todayInTz(viewer.property.timezone);
    const { error: logError } = await supabase.from("reservation_change_logs").insert({
      property_id: viewer.property.id,
      reservation_id: reservationId,
      action_type: "EDIT_RESERVATION",
      changes,
      reason: reason || "Perpanjang check-out via Folio",
      business_date: businessDate,
      changed_by: viewer.staff.id,
    });
    if (logError) {
      return { ok: false, message: `Check-out tersimpan, log gagal: ${logError.message}` };
    }
  }

  revalidateStay(reservationId);
  return {
    ok: true,
    message: `Check-out ${row.code} menjadi ${checkOut} (${nights} malam). Posting kamar mengikuti Night Audit.`,
  };
}

/**
 * Same-day checkout before Night Audit: the guest has no room night charge yet,
 * so post tonight once (idempotent via the room-night unique index) and then
 * continue with the standard check-out balance check.
 */
export async function postRoomNightAndCheckOut(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await actionContext();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  if (!can(viewer.permissions, "fo.actions") && !can(viewer.permissions, "night_audit")) {
    return { ok: false, message: "Your role does not allow check-out." };
  }

  const reservationId = readText(formData, "reservationId");
  const { data: reservationRow } = await supabase
    .from("reservations")
    .select("*")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservationRow) return { ok: false, message: "Reservation not found." };
  const reservation = reservationRow as unknown as Reservation;
  if (reservation.status !== "IN_HOUSE") {
    return { ok: false, message: "Hanya tamu in-house yang dapat check-out." };
  }

  const { data: existingNightCharges } = await supabase
    .from("folio_charges")
    .select("id")
    .eq("reservation_id", reservationId)
    .eq("is_room_night_charge", true)
    .limit(1);
  if (existingNightCharges && existingNightCharges.length > 0) {
    return { ok: false, message: "Room night charge sudah ada. Gunakan Check-Out standar." };
  }

  const businessDate = viewer.property.current_business_date || todayInTz(viewer.property.timezone);
  const nights = Math.max(1, reservation.nights);
  const { error: chargeError } = await supabase.from("folio_charges").insert({
    property_id: viewer.property.id,
    reservation_id: reservationId,
    category: "ROOM",
    description: `Room charge 1 night(s) — ${reservation.meal_plan_code || "RO"}${
      reservation.breakfast_pax > 0 ? ` (${reservation.breakfast_pax} pax)` : ""
    }`,
    quantity: 1,
    unit_price: reservation.room_rate,
    amount: Math.round((reservation.room_total / nights) * 100) / 100,
    tax_amount: Math.round(((reservation.service_charge + reservation.pb1) / nights) * 100) / 100,
    folio_window: "A",
    business_date: businessDate,
    is_room_night_charge: true,
    posted_by: viewer.staff.id,
  });
  if (chargeError) return { ok: false, message: postingErrorMessage(chargeError.message) };

  const [{ data: chargeRows }, { data: paymentRows }] = await Promise.all([
    supabase.from("folio_charges").select("amount, tax_amount, is_voided").eq("reservation_id", reservationId),
    supabase.from("payments").select("method, amount").eq("reservation_id", reservationId),
  ]);
  const chargesTotal = chargesTotalOfRows(chargeRows ?? []);
  const credits = creditTotals(paymentRows ?? []).credits;
  const balanceDue = balanceDueOf(chargesTotal, credits);
  if (balanceDue > 0) {
    revalidateStay(reservationId);
    return {
      ok: false,
      message: `1 malam diposting. Sisa tagihan ${formatIDR(balanceDue)} belum lunas — lunasi lalu Check-Out.`,
    };
  }

  const { error } = await supabase
    .from("reservations")
    .update({ status: "CHECKED_OUT", checked_out_at: new Date().toISOString() })
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  if (reservation.room_id) {
    await supabase
      .from("rooms")
      .update({ status: "DIRTY" })
      .eq("id", reservation.room_id)
      .eq("property_id", viewer.property.id);
  }

  revalidateStay(reservationId);
  return {
    ok: true,
    message: `${reservation.code} diposting 1 malam & check-out. Kamar ditandai kotor.`,
  };
}

export async function addCharge(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const reservationId = readText(formData, "reservationId");
  const addonItemId = readText(formData, "addonItemId");
  let categoryInput = readText(formData, "category") as ChargeCategory;
  let description = readText(formData, "description");
  let unitPrice = Math.max(0, readNumber(formData, "unitPrice", 0));
  let taxBehavior: AddonTaxBehavior =
    readText(formData, "taxBehavior") === "NETT" ? "NETT" : "FOLLOW_PROPERTY";
  const quantity = Math.max(0.01, readNumber(formData, "quantity", 1));
  const folioWindow = readFolioWindow(formData);

  // The catalog is the source of truth for tax behaviour and category. Price
  // and description stay editable so reception can apply a negotiated rate.
  if (addonItemId) {
    const { data: addon } = await supabase
      .from("addon_items")
      .select("id, name, category, unit_price, tax_behavior")
      .eq("id", addonItemId)
      .eq("property_id", viewer.property.id)
      .maybeSingle();
    if (!addon) return { ok: false, message: "Item add-on tidak ditemukan." };
    categoryInput = addon.category as ChargeCategory;
    taxBehavior = addon.tax_behavior as AddonTaxBehavior;
    if (!description) description = addon.name as string;
    if (unitPrice <= 0) unitPrice = Number(addon.unit_price);
  }

  const category = CATEGORIES.includes(categoryInput) ? categoryInput : "OTHER";
  if (!reservationId) return { ok: false, message: "Reservation is required." };
  if (!description) return { ok: false, message: "Describe the add-on charge." };
  if (unitPrice <= 0) return { ok: false, message: "Unit price must be greater than zero." };

  const amount = Math.round(quantity * unitPrice * 100) / 100;
  const tax =
    taxBehavior === "NETT"
      ? 0
      : addOnTax(amount, {
          pb1Rate: Number(viewer.property.pb1_rate),
          serviceChargeEnabled: viewer.property.service_charge_enabled,
          serviceChargeRate: Number(viewer.property.service_charge_rate),
          taxMode: viewer.property.tax_mode,
        });

  const { error } = await supabase.from("folio_charges").insert({
    property_id: viewer.property.id,
    reservation_id: reservationId,
    category,
    description,
    quantity,
    unit_price: unitPrice,
    amount,
    tax_amount: tax,
    folio_window: folioWindow,
    business_date: viewer.property.current_business_date,
    is_room_night_charge: false,
    posted_by: viewer.staff.id,
  });
  if (error) return { ok: false, message: postingErrorMessage(error.message) };

  revalidateStay(reservationId);
  return { ok: true, message: `${description} diposting ke ${FOLIO_WINDOW_LABEL[folioWindow]}.` };
}

export async function recordPayment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const reservationId = readText(formData, "reservationId");
  const methodInput = readText(formData, "method") as PaymentMethod;
  const method = METHODS.includes(methodInput) ? methodInput : "CASH";
  const amount = readNumber(formData, "amount", 0);
  const reference = readText(formData, "reference");
  const notes = readText(formData, "notes");
  const folioWindow = readFolioWindow(formData);
  const isRefund = ["1", "true", "on"].includes(readText(formData, "isRefund"));
  const refundReason = readText(formData, "refundReason");

  if (!reservationId) return { ok: false, message: "Reservation is required." };
  if (amount <= 0) return { ok: false, message: "Amount must be greater than zero." };
  if (isRefund && !REFUND_METHODS.includes(method)) {
    return { ok: false, message: "Refund hanya bisa dicatat lewat Cash, Transfer, QRIS, atau EDC." };
  }
  if (isRefund && !refundReason) {
    return { ok: false, message: "Alasan refund wajib diisi (mis. deposit dikembalikan)." };
  }

  const { data: reservationRow } = await supabase
    .from("reservations")
    .select("id, code, ota_name")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservationRow) return { ok: false, message: "Reservation not found." };

  const { data: activeShift } = await supabase
    .from("shifts")
    .select("id")
    .eq("property_id", viewer.property.id)
    .eq("status", "OPEN")
    .maybeSingle();

  const { error } = await supabase.from("payments").insert({
    property_id: viewer.property.id,
    reservation_id: reservationId,
    shift_id: activeShift?.id ?? null,
    method,
    amount,
    reference: reference || null,
    notes: isRefund ? `Refund: ${refundReason}` : notes || null,
    folio_window: folioWindow,
    business_date: viewer.property.current_business_date,
    received_by: viewer.staff.id,
    is_refund: isRefund,
  });
  if (error) return { ok: false, message: postingErrorMessage(error.message) };

  if (method === "OTA_COLLECT" && !isRefund) {
    const otaName = reservationRow.ota_name || readText(formData, "otaName") || "OTA";
    const { data: existing } = await supabase
      .from("ota_receivables")
      .select("id, amount")
      .eq("reservation_id", reservationId)
      .maybeSingle();

    if (existing) {
      const { error: updateError } = await supabase
        .from("ota_receivables")
        .update({
          amount: Number(existing.amount) + amount,
          status: "UNSETTLED",
          settled_at: null,
          bank_reference: null,
        })
        .eq("id", existing.id);
      if (updateError) return { ok: false, message: updateError.message };
    } else {
      const { error: receivableError } = await supabase.from("ota_receivables").insert({
        property_id: viewer.property.id,
        reservation_id: reservationId,
        ota_name: otaName,
        amount,
        status: "UNSETTLED",
      });
      if (receivableError) return { ok: false, message: receivableError.message };
    }
  }

  revalidateStay(reservationId);
  return {
    ok: true,
    message: isRefund
      ? `Refund ${formatIDR(amount)} via ${method.replaceAll("_", " ")} recorded and deducted from the drawer.`
      : method === "OTA_COLLECT"
        ? `${formatIDR(amount)} recorded as OTA Collect. Receivable added for ${reservationRow.ota_name ?? "OTA"}.`
        : `${formatIDR(amount)} recorded via ${method.replaceAll("_", " ")}.`,
  };
}

export async function searchGuests(rawQuery: string): Promise<GuestMatch[]> {
  const viewer = await getViewer();
  if (!viewer) return [];
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  if (viewer.isDemo) {
    const dataset = createDemoDataset();
    const needle = query.toLowerCase();
    const stays = new Map<string, number>();
    for (const reservation of dataset.reservations) {
      stays.set(reservation.guest_id, (stays.get(reservation.guest_id) ?? 0) + 1);
    }
    return dataset.guests
      .filter((guest) =>
        [guest.full_name, guest.phone ?? "", guest.id_number ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(needle),
      )
      .slice(0, 8)
      .map((guest) => ({
        id: guest.id,
        title: guest.title,
        nationality: guest.nationality,
        full_name: guest.full_name,
        phone: guest.phone,
        email: guest.email,
        id_number: guest.id_number,
        address: guest.address,
        is_blacklisted: guest.is_blacklisted,
        blacklist_reason: guest.blacklist_reason,
        stayCount: stays.get(guest.id) ?? 0,
      }));
  }

  const supabase = await createSupabaseServerClient();
  const safe = query.replace(/[%,()]/g, " ").trim();
  if (!safe) return [];
  const like = `%${safe}%`;
  const { data, error } = await supabase
    .from("guests")
    .select("id, title, nationality, full_name, phone, email, id_number, address, is_blacklisted, blacklist_reason")
    .eq("property_id", viewer.property.id)
    .or(`full_name.ilike.${like},phone.ilike.${like},id_number.ilike.${like}`)
    .limit(8);
  if (error || !data) return [];

  const ids = data.map((guest) => guest.id as string);
  const { data: stayRows } = await supabase
    .from("reservations")
    .select("guest_id")
    .eq("property_id", viewer.property.id)
    .in("guest_id", ids);
  const stays = new Map<string, number>();
  for (const row of stayRows ?? []) {
    stays.set(row.guest_id as string, (stays.get(row.guest_id as string) ?? 0) + 1);
  }

  return data.map((guest) => ({
    id: guest.id as string,
    title: (guest.title as GuestTitle) ?? "Mr.",
    nationality: (guest.nationality as string) ?? "INA",
    full_name: guest.full_name as string,
    phone: (guest.phone as string | null) ?? null,
    email: (guest.email as string | null) ?? null,
    id_number: (guest.id_number as string | null) ?? null,
    address: (guest.address as string | null) ?? null,
    is_blacklisted: Boolean(guest.is_blacklisted),
    blacklist_reason: (guest.blacklist_reason as string | null) ?? null,
    stayCount: stays.get(guest.id as string) ?? 0,
  }));
}

export async function moveFolioCharge(
  chargeId: string,
  targetWindow: FolioWindow,
): Promise<ActionState> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  if (!chargeId) return { ok: false, message: "Tagihan tidak ditemukan." };

  const { data: charge } = await supabase
    .from("folio_charges")
    .select("id, reservation_id, folio_window")
    .eq("id", chargeId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!charge) return { ok: false, message: "Tagihan tidak ditemukan." };
  if (charge.folio_window === targetWindow) {
    return { ok: true, message: `Tagihan sudah berada di ${FOLIO_WINDOW_LABEL[targetWindow]}.` };
  }

  const blocked = await folioMoveBlockedReason(
    supabase,
    viewer.property.id,
    charge.reservation_id as string | null,
  );
  if (blocked) return { ok: false, message: blocked };

  const { error } = await supabase
    .from("folio_charges")
    .update({ folio_window: targetWindow })
    .eq("id", chargeId)
    .eq("property_id", viewer.property.id);

  revalidateStay(charge.reservation_id as string);
  if (error) return { ok: false, message: folioMoveError(error.message) };
  return { ok: true, message: `Tagihan dipindah ke ${FOLIO_WINDOW_LABEL[targetWindow]}.` };
}

export async function moveFolioPayment(
  paymentId: string,
  targetWindow: FolioWindow,
): Promise<ActionState> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  if (!paymentId) return { ok: false, message: "Pembayaran tidak ditemukan." };

  const { data: payment } = await supabase
    .from("payments")
    .select("id, reservation_id, folio_window, method")
    .eq("id", paymentId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!payment) return { ok: false, message: "Pembayaran tidak ditemukan." };
  if (payment.method === "OTA_COLLECT") {
    return { ok: false, message: "Pembayaran OTA Collect terkunci di Folio Utama." };
  }
  if (payment.folio_window === targetWindow) {
    return { ok: true, message: `Pembayaran sudah berada di ${FOLIO_WINDOW_LABEL[targetWindow]}.` };
  }

  const blocked = await folioMoveBlockedReason(
    supabase,
    viewer.property.id,
    payment.reservation_id as string | null,
  );
  if (blocked) return { ok: false, message: blocked };

  const { error } = await supabase
    .from("payments")
    .update({ folio_window: targetWindow })
    .eq("id", paymentId)
    .eq("property_id", viewer.property.id);

  revalidateStay(payment.reservation_id as string);
  if (error) return { ok: false, message: folioMoveError(error.message) };
  return { ok: true, message: `Pembayaran dipindah ke ${FOLIO_WINDOW_LABEL[targetWindow]}.` };
}

// FormData wrappers so the folio rows can submit the move as a one-click form.
export async function moveCharge(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return moveFolioCharge(readText(formData, "chargeId"), readFolioWindow(formData));
}

export async function movePayment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return moveFolioPayment(readText(formData, "paymentId"), readFolioWindow(formData));
}

export async function forceCheckOut(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  if (!viewer.role.is_system_owner && !can(viewer.permissions, "settings.manage")) {
    return { ok: false, message: "Hanya Owner atau staf dengan izin Settings yang dapat Force Check-Out." };
  }

  const reservationId = readText(formData, "reservationId");
  const reason = readText(formData, "forceCheckoutReason");
  if (!reason) return { ok: false, message: "Alasan Force Check-Out wajib diisi." };

  const { data: reservationRow } = await supabase
    .from("reservations")
    .select("*")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservationRow) return { ok: false, message: "Reservation not found." };
  const reservation = reservationRow as unknown as Reservation;
  if (reservation.status !== "IN_HOUSE") {
    return { ok: false, message: "Force Check-Out hanya untuk tamu in-house." };
  }

  const [{ data: chargeRows }, { data: paymentRows }] = await Promise.all([
    supabase.from("folio_charges").select("amount, tax_amount, is_voided").eq("reservation_id", reservationId),
    supabase.from("payments").select("method, amount").eq("reservation_id", reservationId),
  ]);
  const chargesTotal = chargesTotalOfRows(chargeRows ?? []);
  const credits = creditTotals(paymentRows ?? []).credits;
  const balanceDue = Math.round((chargesTotal - credits) * 100) / 100;
  if (balanceDue <= 0) {
    return { ok: false, message: "Tidak ada sisa tagihan. Gunakan Check-Out standar." };
  }

  const now = new Date().toISOString();
  const { error } = await supabase
    .from("reservations")
    .update({
      status: "CHECKED_OUT",
      checked_out_at: now,
      force_checkout_reason: reason,
      force_checked_out_by: viewer.staff.id,
      force_checked_out_at: now,
    })
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  if (reservation.room_id) {
    await supabase
      .from("rooms")
      .update({ status: "DIRTY" })
      .eq("id", reservation.room_id)
      .eq("property_id", viewer.property.id);
  }

  revalidateStay(reservationId);
  return {
    ok: true,
    message: `Force Check-Out ${reservation.code}. Sisa ${formatIDR(balanceDue)} masuk Tagihan Gantung.`,
  };
}

export async function toggleGuestBlacklist(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const guestId = readText(formData, "guestId");
  const blacklisted = readText(formData, "blacklisted") === "1";
  const reason = readText(formData, "blacklistReason");
  const reservationId = readText(formData, "reservationId");
  if (!guestId) return { ok: false, message: "Guest not found." };
  if (blacklisted && !reason) return { ok: false, message: "Alasan blacklist wajib diisi." };

  const { error } = await supabase
    .from("guests")
    .update({
      is_blacklisted: blacklisted,
      blacklist_reason: blacklisted ? reason : null,
    })
    .eq("id", guestId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateStay(reservationId || undefined);
  return {
    ok: true,
    message: blacklisted ? "Tamu ditandai BLACKLIST." : "Status blacklist tamu dicabut.",
  };
}

/**
 * Manual 6 PM release: the room is handed back when a 6 PM Release booking
 * never showed up. Enforced server-side so a stale tab cannot release early.
 */
export async function releaseSixPmRoom(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const reservationId = readText(formData, "reservationId");
  if (!reservationId) return { ok: false, message: "Reservasi tidak ditemukan." };

  const { data: reservation } = await supabase
    .from("reservations")
    .select("id, code, status, guarantee_type, check_in")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservation) return { ok: false, message: "Reservasi tidak ditemukan." };
  if (reservation.status !== "CONFIRMED") {
    return { ok: false, message: "Hanya reservasi CONFIRMED yang dapat dirilis." };
  }
  if (reservation.guarantee_type !== "SIX_PM_RELEASE") {
    return { ok: false, message: "Reservasi ini bukan 6 PM Release." };
  }

  const today = todayInTz(viewer.property.timezone);
  if ((reservation.check_in as string) > today) {
    return { ok: false, message: "Tanggal kedatangan belum tiba." };
  }
  if (minutesInTz(viewer.property.timezone) < SIX_PM_CUTOFF_MINUTES) {
    return { ok: false, message: "Rilis kamar hanya setelah 18:00 waktu properti." };
  }

  const { error } = await supabase
    .from("reservations")
    .update({ status: "CANCELLED" })
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateStay(reservationId);
  return { ok: true, message: `${reservation.code} dirilis. Kamar kembali siap dijual.` };
}

/**
 * True when the property segment is flagged `allow_zero_rate`. A database that
 * has not applied migration 0023 yet falls back to the built-in complimentary
 * vocabulary so the modal keeps working.
 */
async function segmentAllowsZeroRate(
  supabase: ServerSupabase,
  propertyId: string,
  segment: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("market_segments")
    .select("allow_zero_rate")
    .eq("property_id", propertyId)
    .eq("code", segment)
    .maybeSingle();
  if (error) return ZERO_RATE_SEGMENTS.includes(segment);
  return Boolean(data?.allow_zero_rate);
}

const VOID_ERRORS: Record<string, string> = {
  REASON_REQUIRED: "Alasan void wajib diisi.",
  ALREADY_VOIDED: "Tagihan ini sudah di-void sebelumnya.",
  CHARGE_NOT_FOUND: "Tagihan tidak ditemukan pada properti ini.",
  POSTING_DATE_LOCKED_USE_REBATE:
    "Tagihan dari tanggal buku yang sudah ditutup tidak dapat di-void. Gunakan Rebate.",
  FORBIDDEN: "Role Anda tidak memiliki izin verifikasi Finance.",
};

const REBATE_ERRORS: Record<string, string> = {
  REASON_REQUIRED: "Alasan rebate wajib diisi.",
  INVALID_REBATE_AMOUNT: "Nominal rebate harus lebih besar dari nol.",
  CHARGE_NOT_FOUND: "Tagihan tidak ditemukan pada properti ini.",
  CHARGE_VOIDED: "Tagihan sudah di-void, tidak dapat direbate.",
  REBATE_NOT_REBATABLE: "Baris rebate tidak dapat direbate ulang.",
  NOTHING_TO_REBATE: "Tagihan ini tidak memiliki nilai yang bisa direbate.",
  ALREADY_FULLY_REBATED: "Tagihan ini sudah direbate penuh.",
  REBATE_EXCEEDS_REMAINING: "Nominal rebate melebihi sisa tagihan yang bisa direbate.",
  FORBIDDEN: "Role Anda tidak memiliki izin verifikasi Finance.",
};

function rpcErrorMessage(message: string, table: Record<string, string>): string {
  for (const [code, copy] of Object.entries(table)) {
    if (message.includes(code)) return copy;
  }
  return message;
}

/** Hospitality void: same-business-date charge cancelled with a mandatory reason. */
export async function voidFolioCharge(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  if (
    !viewer.role.is_system_owner &&
    !can(viewer.permissions, "finance.verify") &&
    !can(viewer.permissions, "settings.manage")
  ) {
    return { ok: false, message: "Void hanya untuk Finance yang memverifikasi atau Owner." };
  }

  const chargeId = readText(formData, "chargeId");
  const reason = readText(formData, "reason");
  const reservationId = readText(formData, "reservationId");
  if (!chargeId) return { ok: false, message: "Tagihan tidak ditemukan." };
  if (!reason) return { ok: false, message: "Alasan void wajib diisi." };

  const { error } = await supabase.rpc("void_folio_charge", {
    p_charge_id: chargeId,
    p_reason: reason,
  });
  if (error) return { ok: false, message: rpcErrorMessage(error.message, VOID_ERRORS) };

  revalidateStay(reservationId || undefined);
  return { ok: true, message: "Tagihan di-void. Nominal tidak lagi dihitung di folio." };
}

/** Rebate: negative adjustment for a charge locked on a closed business date. */
export async function rebateFolioCharge(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await actionContext();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  if (
    !viewer.role.is_system_owner &&
    !can(viewer.permissions, "finance.verify") &&
    !can(viewer.permissions, "settings.manage")
  ) {
    return { ok: false, message: "Rebate hanya untuk Finance yang memverifikasi atau Owner." };
  }

  const chargeId = readText(formData, "chargeId");
  const reason = readText(formData, "reason");
  const amount = readNumber(formData, "amount", 0);
  const reservationId = readText(formData, "reservationId");
  if (!chargeId) return { ok: false, message: "Tagihan tidak ditemukan." };
  if (!reason) return { ok: false, message: "Alasan rebate wajib diisi." };
  if (amount <= 0) return { ok: false, message: "Nominal rebate harus lebih besar dari nol." };

  const { error } = await supabase.rpc("rebate_folio_charge", {
    p_charge_id: chargeId,
    p_amount: amount,
    p_reason: reason,
  });
  if (error) return { ok: false, message: rpcErrorMessage(error.message, REBATE_ERRORS) };

  revalidateStay(reservationId || undefined);
  return { ok: true, message: `Rebate ${formatIDR(amount)} dicatat sebagai baris negatif.` };
}
