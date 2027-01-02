"use server";

import { revalidatePath } from "next/cache";
import { computeChargesFromTotal } from "@/lib/charges";
import { formatDate, nightsBetween, todayInTz } from "@/lib/format";
import { saveGuestIdCard } from "@/lib/guest-id";
import {
  alignNightlyRates,
  lockedNightDates,
  mergeLockedNightRates,
  nightlyRatesSignature,
  parseNightlyRatesPayload,
  resolveNightlyPricing,
  stayDates,
} from "@/lib/nightly";
import { isBookingSource } from "@/lib/booking-sources";
import { isGuestSegment } from "@/lib/segments";
import type {
  BookingSource,
  ChangeDiff,
  GuestSegment,
  GuestTitle,
  GuaranteeType,
  RateAction,
  Reservation,
  Room,
} from "@/lib/types";
import {
  actionContext,
  isIsoDate,
  readNumber,
  readText,
  type ActionState,
} from "./_context";

const RATE_ACTIONS: RateAction[] = ["KEEP_OLD", "USE_NEW", "CUSTOM"];
const OLD_ROOM_STATUSES = ["CLEAN", "DIRTY", "OUT_OF_ORDER"] as const;
const GUARANTEE_TYPES: GuaranteeType[] = ["GUARANTEED", "SIX_PM_RELEASE", "TENTATIVE"];
const TITLES: GuestTitle[] = ["Mr.", "Mrs.", "Ms."];

const round2 = (value: number) => Math.round(value * 100) / 100;

const MOVE_ERRORS: Record<string, string> = {
  AUTH_REQUIRED: "Sesi berakhir. Silakan masuk kembali.",
  FORBIDDEN: "Peran Anda tidak memiliki izin Front Office (fo.actions).",
  RESERVATION_NOT_FOUND: "Reservasi tidak ditemukan.",
  ROOM_MOVE_REQUIRES_IN_HOUSE: "Pindah kamar hanya untuk tamu yang sedang in-house.",
  ROOM_MOVE_SAME_ROOM: "Kamar tujuan sama dengan kamar saat ini.",
  TARGET_ROOM_NOT_FOUND: "Kamar tujuan tidak ditemukan.",
  TARGET_ROOM_NOT_CLEAN: "Kamar tujuan harus berstatus Vacant Clean.",
  TARGET_ROOM_OCCUPIED: "Kamar tujuan sudah terisi pada tanggal menginap tamu ini.",
  ROOM_MOVE_REASON_REQUIRED: "Alasan pindah kamar wajib diisi.",
  INVALID_OLD_ROOM_STATUS: "Status kamar lama tidak valid.",
  INVALID_RATE_ACTION: "Opsi penanganan tarif tidak valid.",
  INVALID_NEW_RATE: "Tarif baru harus lebih dari nol.",
};

function moveErrorMessage(message: string): string {
  const key = Object.keys(MOVE_ERRORS).find((code) => message.includes(code));
  return key ? MOVE_ERRORS[key] : message;
}

function revalidateStay(reservationId: string) {
  revalidatePath("/dashboard");
  revalidatePath("/rooms");
  revalidatePath("/finance");
  revalidatePath("/reports");
  revalidatePath(`/reservations/${reservationId}`);
}

function differs(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined || a === "") {
    return !(b === null || b === undefined || b === "");
  }
  if (b === null || b === undefined || b === "") return true;
  if (typeof a === "number" || typeof b === "number") {
    return Number(a) !== Number(b);
  }
  return String(a) !== String(b);
}

function pushChange(changes: ChangeDiff, field: string, oldValue: unknown, newValue: unknown) {
  if (differs(oldValue, newValue)) {
    changes[field] = { old: oldValue ?? null, new: newValue ?? null };
  }
}

/**
 * Room Move is a single atomic RPC: reservation + both rooms + room_moves +
 * reservation_change_logs succeed or roll back together. Posted folio_charges
 * are never touched, so Night Audit keeps ownership of posted nights.
 */
export async function moveRoom(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase } = ctx;

  const reservationId = readText(formData, "reservationId");
  const toRoomId = readText(formData, "toRoomId");
  const oldRoomStatus = readText(formData, "oldRoomStatus") || "DIRTY";
  const rateAction = readText(formData, "rateAction") as RateAction;
  const customRate = readNumber(formData, "customRate", 0);
  const reason = readText(formData, "reason");

  if (!reservationId || !toRoomId) {
    return { ok: false, message: "Kamar tujuan wajib dipilih." };
  }
  if (!RATE_ACTIONS.includes(rateAction)) {
    return { ok: false, message: "Opsi penanganan tarif tidak valid." };
  }
  if (!OLD_ROOM_STATUSES.includes(oldRoomStatus as (typeof OLD_ROOM_STATUSES)[number])) {
    return { ok: false, message: "Status kamar lama tidak valid." };
  }
  if (!reason) {
    return { ok: false, message: "Alasan pindah kamar wajib diisi." };
  }
  if (rateAction === "CUSTOM" && customRate <= 0) {
    return { ok: false, message: "Tarif custom harus lebih dari nol." };
  }

  const { data, error } = await supabase.rpc("move_room", {
    p_reservation_id: reservationId,
    p_to_room_id: toRoomId,
    p_old_room_status: oldRoomStatus,
    p_rate_action: rateAction,
    p_custom_rate: rateAction === "CUSTOM" ? customRate : null,
    p_reason: reason,
  });

  if (error) return { ok: false, message: moveErrorMessage(error.message) };

  revalidateStay(reservationId);
  const result = (data ?? {}) as { from_room?: string; to_room?: string; new_rate?: number };
  return {
    ok: true,
    message: `Tamu dipindahkan dari kamar ${result.from_room ?? "—"} ke ${result.to_room ?? "—"}. Riwayat tersimpan.`,
  };
}

/**
 * State-aware reservation edit:
 *   CONFIRMED  schedule, room type/room, meal plan, rate, segment, pax, guest
 *   IN_HOUSE   check-out, rate (unposted nights), meal plan, segment, pax, guest
 *   closed     notes only
 * Any room_rate change requires a reason and is logged as RATE_OVERRIDE.
 */
export async function updateReservation(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const reservationId = readText(formData, "reservationId");
  if (!reservationId) return { ok: false, message: "Reservasi tidak ditemukan." };

  const { data: reservationRow } = await supabase
    .from("reservations")
    .select("*")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservationRow) return { ok: false, message: "Reservasi tidak ditemukan." };
  const reservation = reservationRow as unknown as Reservation;

  const businessDate =
    viewer.property.current_business_date || todayInTz(viewer.property.timezone);
  const notes = readText(formData, "notes");
  const reason = readText(formData, "reason");

  const isClosed = ["CHECKED_OUT", "CANCELLED", "NO_SHOW"].includes(reservation.status);
  if (isClosed) {
    const changes: ChangeDiff = {};
    pushChange(changes, "notes", reservation.notes, notes || null);
    if (Object.keys(changes).length === 0) {
      return { ok: true, message: "Tidak ada perubahan untuk disimpan." };
    }
    const { error } = await supabase
      .from("reservations")
      .update({ notes: notes || null })
      .eq("id", reservationId)
      .eq("property_id", viewer.property.id);
    if (error) return { ok: false, message: error.message };

    const { error: logError } = await supabase.from("reservation_change_logs").insert({
      property_id: viewer.property.id,
      reservation_id: reservationId,
      action_type: "EDIT_RESERVATION",
      changes,
      reason: reason || null,
      business_date: businessDate,
      changed_by: viewer.staff.id,
    });
    if (logError) return { ok: false, message: `Catatan tersimpan, log gagal: ${logError.message}` };

    revalidateStay(reservationId);
    return { ok: true, message: "Catatan reservasi diperbarui." };
  }

  const isConfirmed = reservation.status === "CONFIRMED";
  const checkIn = isConfirmed ? readText(formData, "checkIn") || reservation.check_in : reservation.check_in;
  const checkOut = readText(formData, "checkOut") || reservation.check_out;
  const submittedRate = readNumber(formData, "roomRate", Number(reservation.room_rate));
  const adults = Math.max(1, Math.round(readNumber(formData, "adults", reservation.adults)));
  const children = Math.max(0, Math.round(readNumber(formData, "children", reservation.children)));
  const breakfastPax = Math.max(
    0,
    Math.round(readNumber(formData, "breakfastPax", reservation.breakfast_pax)),
  );
  const segmentInput = readText(formData, "segment") as GuestSegment;
  const segment = isGuestSegment(segmentInput) ? segmentInput : reservation.segment;
  const sourceInput = readText(formData, "source");
  const source: BookingSource = isBookingSource(sourceInput) ? sourceInput : reservation.source;
  const otaName = readText(formData, "otaName");
  const guaranteeInput = readText(formData, "guaranteeType") as GuaranteeType;
  const guaranteeType = GUARANTEE_TYPES.includes(guaranteeInput)
    ? guaranteeInput
    : reservation.guarantee_type;
  const mealPlanCode = readText(formData, "mealPlanCode") || reservation.meal_plan_code;
  const roomTypeId = isConfirmed
    ? readText(formData, "roomTypeId") || reservation.room_type_id
    : reservation.room_type_id;
  const roomIdInput = isConfirmed ? readText(formData, "roomId") : reservation.room_id ?? "";

  if (!isIsoDate(checkIn) || !isIsoDate(checkOut)) {
    return { ok: false, message: "Check-in dan check-out wajib diisi dengan tanggal valid." };
  }
  if (checkOut <= checkIn) {
    return { ok: false, message: "Check-out harus setelah check-in." };
  }
  if (!isConfirmed && checkIn !== reservation.check_in) {
    return { ok: false, message: "Check-in tamu in-house terkunci. Gunakan Pindah Kamar untuk perubahan kamar." };
  }
  if (submittedRate <= 0) {
    return { ok: false, message: "Tarif per malam harus lebih dari nol." };
  }
  if (source === "OTA" && !otaName && !reservation.ota_name) {
    return { ok: false, message: "Nama OTA wajib diisi untuk sumber booking OTA." };
  }

  const nights = nightsBetween(checkIn, checkOut);
  const stayNightDates = stayDates(checkIn, checkOut).slice(0, nights);

  // Nights Night Audit already closed: everything before the business date plus
  // every business date with an active room-night charge. Their price is frozen.
  const { data: postedNightRows } = await supabase
    .from("folio_charges")
    .select("business_date, is_voided")
    .eq("reservation_id", reservationId)
    .eq("is_room_night_charge", true);
  const postedNightDates = (postedNightRows ?? [])
    .filter((row) => !row.is_voided)
    .map((row) => row.business_date)
    .filter((value): value is string => typeof value === "string" && value.length > 0);

  const lockedNights = lockedNightDates(stayNightDates, businessDate, postedNightDates);
  const droppedLockedNights = lockedNightDates(
    stayDates(reservation.check_in, reservation.check_out).slice(
      0,
      Math.max(1, reservation.nights),
    ),
    businessDate,
    postedNightDates,
  ).filter((date) => !stayNightDates.includes(date));
  if (droppedLockedNights.length > 0) {
    return {
      ok: false,
      message: `Malam ${droppedLockedNights
        .map((date) => formatDate(date))
        .join(", ")} sudah diposting atau masuk tanggal buku yang ditutup, jadi tidak dapat dihapus.`,
    };
  }

  const storedNightlyRates = parseNightlyRatesPayload(reservation.nightly_rates);
  const storedNightRate = (date: string) => {
    const stored = storedNightlyRates?.find((entry) => entry.date === date);
    return stored ? stored.rate : Number(reservation.room_rate);
  };
  // Locked nights keep their stored price, so room_total, service charge, PB1 and
  // total_amount are always rebuilt from the combined locked + edited nights.
  const pricing = resolveNightlyPricing(
    mergeLockedNightRates(
      alignNightlyRates(parseNightlyRatesPayload(readText(formData, "nightlyRates")), {
        checkIn,
        checkOut,
        nights,
        fallbackRate: submittedRate,
      }),
      lockedNights,
      storedNightRate,
    ),
    submittedRate,
    nights,
  );
  const roomRate = pricing.roomRate;
  const nightlyChanged =
    nightlyRatesSignature(pricing.nightly) !== nightlyRatesSignature(storedNightlyRates);
  const rateChanged = round2(roomRate) !== round2(Number(reservation.room_rate)) || nightlyChanged;
  if (rateChanged && !reason) {
    return { ok: false, message: "Alasan Perubahan Tarif wajib diisi saat tarif diubah." };
  }

  const { data: roomTypeRow } = await supabase
    .from("room_types")
    .select("id, name, base_rate")
    .eq("id", roomTypeId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!roomTypeRow) return { ok: false, message: "Kategori kamar tidak ditemukan." };

  const { data: oldRoomTypeRow } = await supabase
    .from("room_types")
    .select("id, name")
    .eq("id", reservation.room_type_id)
    .maybeSingle();
  const { data: oldRoomRow } = reservation.room_id
    ? await supabase
        .from("rooms")
        .select("id, room_number")
        .eq("id", reservation.room_id)
        .maybeSingle()
    : { data: null };

  let roomRow: Pick<Room, "id" | "room_number" | "room_type_id" | "status"> | null = null;
  if (roomIdInput) {
    const { data } = await supabase
      .from("rooms")
      .select("id, room_number, room_type_id, status")
      .eq("id", roomIdInput)
      .eq("property_id", viewer.property.id)
      .maybeSingle();
    if (!data) return { ok: false, message: "Kamar tidak ditemukan." };
    roomRow = data as Pick<Room, "id" | "room_number" | "room_type_id" | "status">;
    if (roomRow.status === "OUT_OF_ORDER") {
      return { ok: false, message: `Kamar ${roomRow.room_number} sedang out of order.` };
    }
    if (roomRow.room_type_id !== roomTypeId) {
      return { ok: false, message: "Kamar yang dipilih tidak sesuai dengan kategori kamar." };
    }

    const { data: roomOverlap } = await supabase
      .from("reservations")
      .select("id")
      .eq("property_id", viewer.property.id)
      .eq("room_id", roomRow.id)
      .in("status", ["CONFIRMED", "IN_HOUSE"])
      .neq("id", reservationId)
      .lt("check_in", checkOut)
      .gt("check_out", checkIn)
      .limit(1);
    if (roomOverlap && roomOverlap.length > 0) {
      return {
        ok: false,
        message: `Kamar ${roomRow.room_number} sudah terisi pada tanggal tersebut.`,
      };
    }
  }

  if (isConfirmed) {
    const { count: roomCount } = await supabase
      .from("rooms")
      .select("id", { count: "exact", head: true })
      .eq("property_id", viewer.property.id)
      .eq("room_type_id", roomTypeId)
      .neq("status", "OUT_OF_ORDER");
    const { data: typeOverlap } = await supabase
      .from("reservations")
      .select("id")
      .eq("property_id", viewer.property.id)
      .eq("room_type_id", roomTypeId)
      .in("status", ["CONFIRMED", "IN_HOUSE"])
      .neq("id", reservationId)
      .lt("check_in", checkOut)
      .gt("check_out", checkIn);
    if ((typeOverlap?.length ?? 0) >= (roomCount ?? 0)) {
      return {
        ok: false,
        message: "Kategori kamar sudah penuh untuk tanggal tersebut. Pilih kategori atau tanggal lain.",
      };
    }
  }

  if (!isConfirmed && checkOut > reservation.check_out && reservation.room_id) {
    const { data: extensionConflict } = await supabase
      .from("reservations")
      .select("id, code")
      .eq("property_id", viewer.property.id)
      .eq("room_id", reservation.room_id)
      .in("status", ["CONFIRMED", "IN_HOUSE"])
      .neq("id", reservationId)
      .lt("check_in", checkOut)
      .gt("check_out", reservation.check_out)
      .limit(1);
    if (extensionConflict && extensionConflict.length > 0) {
      return {
        ok: false,
        message: `Kamar ${oldRoomRow?.room_number ?? ""} sudah dibooking (${extensionConflict[0].code}) pada tanggal perpanjangan. Pindahkan tamu lewat tombol "Pindah Kamar" terlebih dahulu.`,
      };
    }
  }

  if (rateChanged && reservation.status === "IN_HOUSE" && lockedNights.length >= nights) {
    return {
      ok: false,
      message: "Semua malam sudah diposting. Tarif tidak dapat diubah lagi.",
    };
  }

  // Same rule as New Reservation: only active plans can be assigned, but a plan
  // already attached to this reservation stays valid when it is deactivated.
  const mealPlanColumns = "id, code, includes_breakfast, breakfast_rate_per_pax";
  let mealPlanRow = (
    await supabase
      .from("meal_plans")
      .select(mealPlanColumns)
      .eq("property_id", viewer.property.id)
      .eq("code", mealPlanCode)
      .eq("is_active", true)
      .maybeSingle()
  ).data;
  if (!mealPlanRow && reservation.meal_plan_code === mealPlanCode) {
    mealPlanRow = (
      await supabase
        .from("meal_plans")
        .select(mealPlanColumns)
        .eq("property_id", viewer.property.id)
        .eq("code", mealPlanCode)
        .maybeSingle()
    ).data;
  }
  if (!mealPlanRow) {
    return { ok: false, message: "Paket meal plan tidak aktif atau tidak ditemukan." };
  }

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
    if (plan.room_type_id && plan.room_type_id !== roomTypeId) {
      return { ok: false, message: "Rate plan tidak berlaku untuk kategori kamar ini." };
    }
    if (!plan.is_active && plan.id !== reservation.rate_plan_id) {
      return { ok: false, message: "Rate plan sudah nonaktif." };
    }
    ratePlanRow = { id: plan.id as string, code: plan.code as string };
  }

  const includesBreakfast = Boolean(mealPlanRow.includes_breakfast);
  const effectiveBreakfastPax = includesBreakfast ? breakfastPax : 0;
  const breakfastRatePerPax = includesBreakfast
    ? Number(mealPlanRow.breakfast_rate_per_pax ?? 0)
    : 0;

  const breakdown = computeChargesFromTotal(pricing.roomGross, {
    pb1Rate: Number(viewer.property.pb1_rate),
    serviceChargeEnabled: viewer.property.service_charge_enabled,
    serviceChargeRate: Number(viewer.property.service_charge_rate),
    taxMode: viewer.property.tax_mode,
  });
  const breakfastAllocation =
    includesBreakfast && effectiveBreakfastPax > 0
      ? Math.min(
          breakdown.total,
          round2(breakfastRatePerPax * effectiveBreakfastPax * nights),
        )
      : 0;

  const nextRoomId = roomIdInput || null;
  const nextOtaName = source === "OTA" ? otaName || reservation.ota_name : null;

  const changes: ChangeDiff = {};
  pushChange(changes, "check_in", reservation.check_in, checkIn);
  pushChange(changes, "check_out", reservation.check_out, checkOut);
  pushChange(changes, "nights", reservation.nights, nights);
  pushChange(changes, "room_type", oldRoomTypeRow?.name ?? null, roomTypeRow.name);
  pushChange(changes, "room", oldRoomRow?.room_number ?? null, roomRow?.room_number ?? null);
  pushChange(changes, "room_rate", Number(reservation.room_rate), roomRate);
  if (nightlyChanged) {
    changes.nightly_rates = { old: storedNightlyRates, new: pricing.nightly };
  }
  pushChange(changes, "room_total", Number(reservation.room_total), breakdown.roomTotal);
  pushChange(changes, "service_charge", Number(reservation.service_charge), breakdown.serviceCharge);
  pushChange(changes, "pb1", Number(reservation.pb1), breakdown.pb1);
  pushChange(changes, "total_amount", Number(reservation.total_amount), breakdown.total);
  pushChange(changes, "rate_plan", reservation.rate_plan_code ?? null, ratePlanRow?.code ?? null);
  pushChange(changes, "meal_plan", reservation.meal_plan_code, mealPlanCode);
  pushChange(changes, "breakfast_pax", reservation.breakfast_pax, effectiveBreakfastPax);
  pushChange(changes, "breakfast_allocation", Number(reservation.breakfast_allocation), breakfastAllocation);
  pushChange(changes, "segment", reservation.segment, segment);
  pushChange(changes, "source", reservation.source, source);
  pushChange(changes, "ota_name", reservation.ota_name, nextOtaName);
  pushChange(changes, "guarantee_type", reservation.guarantee_type, guaranteeType);
  pushChange(changes, "adults", reservation.adults, adults);
  pushChange(changes, "children", reservation.children, children);
  pushChange(changes, "notes", reservation.notes, notes || null);

  const guestFields: {
    full_name?: string;
    phone?: string | null;
    id_number?: string | null;
    address?: string | null;
    nationality?: string;
    title?: GuestTitle;
  } = {};
  const guestName = readText(formData, "guestName");
  const guestPhone = readText(formData, "guestPhone");
  const guestIdNumber = readText(formData, "guestIdNumber");
  const guestAddress = readText(formData, "guestAddress");
  const hasGuestAddress = formData.has("guestAddress");
  const guestNationality = (readText(formData, "guestNationality") || "").toUpperCase();
  const guestTitleInput = readText(formData, "guestTitle") as GuestTitle;
  const idCardData = readText(formData, "idCardData");

  if (guestName) guestFields.full_name = guestName;
  guestFields.phone = guestPhone || null;
  guestFields.id_number = guestIdNumber || null;
  if (hasGuestAddress) guestFields.address = guestAddress || null;
  if (/^[A-Z]{3}$/.test(guestNationality)) guestFields.nationality = guestNationality;
  if (TITLES.includes(guestTitleInput)) guestFields.title = guestTitleInput;

  const { data: guestRow } = await supabase
    .from("guests")
    .select("id, title, nationality, full_name, phone, id_number, address, id_card_path")
    .eq("id", reservation.guest_id)
    .maybeSingle();
  if (guestRow) {
    pushChange(changes, "guest.full_name", guestRow.full_name, guestFields.full_name ?? guestRow.full_name);
    pushChange(changes, "guest.phone", guestRow.phone, guestFields.phone);
    pushChange(changes, "guest.id_number", guestRow.id_number, guestFields.id_number);
    if (hasGuestAddress) {
      pushChange(changes, "guest.address", guestRow.address, guestFields.address);
    }
    pushChange(changes, "guest.nationality", guestRow.nationality, guestFields.nationality ?? guestRow.nationality);
    pushChange(changes, "guest.title", guestRow.title, guestFields.title ?? guestRow.title);
  }

  if (Object.keys(changes).length === 0 && !idCardData) {
    return { ok: true, message: "Tidak ada perubahan untuk disimpan." };
  }

  const { error: reservationError } = await supabase
    .from("reservations")
    .update({
      room_id: nextRoomId,
      room_type_id: roomTypeId,
      rate_plan_id: ratePlanRow?.id ?? null,
      rate_plan_code: ratePlanRow?.code ?? null,
      meal_plan_id: mealPlanRow.id,
      meal_plan_code: mealPlanCode,
      breakfast_pax: effectiveBreakfastPax,
      breakfast_rate_per_pax: breakfastRatePerPax,
      breakfast_allocation: breakfastAllocation,
      check_in: checkIn,
      check_out: checkOut,
      nights,
      adults,
      children,
      segment,
      source,
      ota_name: nextOtaName,
      guarantee_type: guaranteeType,
      room_rate: roomRate,
      room_total: breakdown.roomTotal,
      nightly_rates: pricing.nightly,
      service_charge: breakdown.serviceCharge,
      pb1: breakdown.pb1,
      total_amount: breakdown.total,
      notes: notes || null,
    })
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id);
  if (reservationError) return { ok: false, message: reservationError.message };

  if (guestRow && Object.keys(guestFields).length > 0) {
    const { error: guestError } = await supabase
      .from("guests")
      .update(guestFields)
      .eq("id", reservation.guest_id)
      .eq("property_id", viewer.property.id);
    if (guestError) return { ok: false, message: `Reservasi tersimpan, profil tamu gagal: ${guestError.message}` };
  }

  if (idCardData) {
    const stored = await saveGuestIdCard(supabase, viewer.property.id, reservation.guest_id, idCardData);
    if (!stored.ok) return { ok: false, message: stored.message };
    changes["guest.id_card_path"] = { old: guestRow?.id_card_path ?? null, new: stored.path };
  }

  const { error: logError } = await supabase.from("reservation_change_logs").insert({
    property_id: viewer.property.id,
    reservation_id: reservationId,
    action_type: rateChanged ? "RATE_OVERRIDE" : "EDIT_RESERVATION",
    changes,
    reason: reason || null,
    business_date: businessDate,
    changed_by: viewer.staff.id,
  });
  if (logError) return { ok: false, message: `Reservasi tersimpan, log gagal: ${logError.message}` };

  revalidateStay(reservationId);
  return {
    ok: true,
    message: rateChanged
      ? "Reservasi & tarif diperbarui. Perubahan tarif tercatat dengan alasan."
      : "Reservasi diperbarui dan riwayat perubahan tersimpan.",
  };
}
