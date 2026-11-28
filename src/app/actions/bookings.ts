"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addOnTax, computeCharges } from "@/lib/charges";
import { formatIDR, nightsBetween } from "@/lib/format";
import type { BookingSource, ChargeCategory, PaymentMethod, Reservation } from "@/lib/types";
import {
  actionContext,
  isIsoDate,
  randomCode,
  readNumber,
  readText,
  type ActionState,
} from "./_context";

const SOURCES: BookingSource[] = ["WALK_IN", "DIRECT_WA", "OTA"];
const CATEGORIES: ChargeCategory[] = [
  "EXTRA_BED",
  "EARLY_CHECKOUT",
  "LATE_CHECKOUT",
  "FNB",
  "MINIBAR",
  "LAUNDRY",
  "OTHER",
];
const METHODS: PaymentMethod[] = [
  "CASH",
  "TRANSFER",
  "QRIS",
  "OTA_COLLECT",
  "DEPOSIT",
  "DEPOSIT_REFUND",
];

const sourcePrefix: Record<BookingSource, string> = {
  WALK_IN: "BKG-WI",
  DIRECT_WA: "BKG-WA",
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

  const guestName = readText(formData, "guestName");
  const phone = readText(formData, "phone");
  const email = readText(formData, "email");
  const roomId = readText(formData, "roomId");
  const checkIn = readText(formData, "checkIn");
  const checkOut = readText(formData, "checkOut");
  const adults = Math.max(1, Math.round(readNumber(formData, "adults", 1)));
  const children = Math.max(0, Math.round(readNumber(formData, "children", 0)));
  const sourceInput = readText(formData, "source") as BookingSource;
  const source = SOURCES.includes(sourceInput) ? sourceInput : "WALK_IN";
  const otaName = readText(formData, "otaName");
  const notes = readText(formData, "notes");
  const deposit = Math.max(0, readNumber(formData, "deposit", 0));

  if (!guestName) return { ok: false, message: "Guest name is required." };
  if (!roomId) return { ok: false, message: "Select a room." };
  if (!isIsoDate(checkIn) || !isIsoDate(checkOut)) {
    return { ok: false, message: "Check-in and check-out dates are required." };
  }
  if (checkOut <= checkIn) {
    return { ok: false, message: "Check-out must be after check-in." };
  }
  if (source === "OTA" && !otaName) {
    return { ok: false, message: "OTA name is required for OTA bookings." };
  }

  const { data: roomRow, error: roomError } = await supabase
    .from("rooms")
    .select("*")
    .eq("id", roomId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (roomError || !roomRow) return { ok: false, message: "Room not found." };
  if (roomRow.status === "OUT_OF_ORDER") {
    return { ok: false, message: `Room ${roomRow.room_number} is out of order.` };
  }

  const { data: roomTypeRow } = await supabase
    .from("room_types")
    .select("*")
    .eq("id", roomRow.room_type_id)
    .maybeSingle();
  if (!roomTypeRow) return { ok: false, message: "Room type not found." };

  const { data: overlapping } = await supabase
    .from("reservations")
    .select("id")
    .eq("room_id", roomId)
    .in("status", ["CONFIRMED", "IN_HOUSE"])
    .lt("check_in", checkOut)
    .gt("check_out", checkIn)
    .limit(1);
  if (overlapping && overlapping.length > 0) {
    return { ok: false, message: `Room ${roomRow.room_number} is already booked for those dates.` };
  }

  const rate = readNumber(formData, "roomRate", 0) || Number(roomTypeRow.base_rate);
  if (rate <= 0) return { ok: false, message: "Nightly rate must be greater than zero." };

  const nights = nightsBetween(checkIn, checkOut);
  const breakdown = computeCharges(rate, nights, {
    pb1Rate: Number(viewer.property.pb1_rate),
    serviceChargeEnabled: viewer.property.service_charge_enabled,
    serviceChargeRate: Number(viewer.property.service_charge_rate),
    taxMode: viewer.property.tax_mode,
  });

  let guestId: string | null = null;
  if (phone) {
    const { data: existing } = await supabase
      .from("guests")
      .select("id")
      .eq("property_id", viewer.property.id)
      .eq("phone", phone)
      .maybeSingle();
    guestId = existing?.id ?? null;
  }
  if (!guestId) {
    const { data: guest, error: guestError } = await supabase
      .from("guests")
      .insert({
        property_id: viewer.property.id,
        full_name: guestName,
        phone: phone || null,
        email: email || null,
      })
      .select("id")
      .single();
    if (guestError || !guest) {
      return { ok: false, message: guestError?.message ?? "Unable to save the guest." };
    }
    guestId = guest.id;
  }

  const { data: reservation, error: reservationError } = await supabase
    .from("reservations")
    .insert({
      property_id: viewer.property.id,
      code: randomCode(sourcePrefix[source]),
      guest_id: guestId,
      room_id: roomId,
      room_type_id: roomRow.room_type_id,
      rate_plan_id: readText(formData, "ratePlanId") || null,
      check_in: checkIn,
      check_out: checkOut,
      nights,
      adults,
      children,
      source,
      ota_name: source === "OTA" ? otaName : null,
      status: "CONFIRMED",
      room_rate: rate,
      room_total: breakdown.roomTotal,
      service_charge: breakdown.serviceCharge,
      pb1: breakdown.pb1,
      total_amount: breakdown.total,
      deposit_amount: deposit,
      notes: notes || null,
      created_by: viewer.staff.id,
    })
    .select("*")
    .single();

  if (reservationError || !reservation) {
    return { ok: false, message: reservationError?.message ?? "Unable to create the reservation." };
  }

  const { error: chargeError } = await supabase.from("folio_charges").insert({
    property_id: viewer.property.id,
    reservation_id: reservation.id,
    category: "ROOM",
    description: `Room charge ${nights} night(s) @ ${formatIDR(rate)}`,
    quantity: nights,
    unit_price: rate,
    amount: breakdown.roomTotal,
    tax_amount: breakdown.serviceCharge + breakdown.pb1,
    posted_by: viewer.staff.id,
  });
  if (chargeError) {
    return { ok: false, message: `Reservation created but the room charge failed: ${chargeError.message}` };
  }

  if (deposit > 0) {
    const { data: activeShift } = await supabase
      .from("shifts")
      .select("id")
      .eq("property_id", viewer.property.id)
      .eq("status", "OPEN")
      .maybeSingle();

    await supabase.from("payments").insert({
      property_id: viewer.property.id,
      reservation_id: reservation.id,
      shift_id: activeShift?.id ?? null,
      method: "DEPOSIT",
      amount: deposit,
      reference: "Deposit at booking",
      received_by: viewer.staff.id,
    });
  }

  revalidateStay(reservation.id);
  redirect(`/reservations/${reservation.id}?created=1`);
}

export async function checkIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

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
    supabase.from("folio_charges").select("amount, tax_amount").eq("reservation_id", reservationId),
    supabase.from("payments").select("method, amount").eq("reservation_id", reservationId),
  ]);

  const chargesTotal = (chargeRows ?? []).reduce(
    (total, row) => total + Number(row.amount) + Number(row.tax_amount),
    0,
  );
  let credits = 0;
  let hasOtaCollect = false;
  for (const payment of paymentRows ?? []) {
    const amount = Number(payment.amount);
    if (payment.method === "DEPOSIT_REFUND") credits -= amount;
    else credits += amount;
    if (payment.method === "OTA_COLLECT") hasOtaCollect = true;
  }
  const balanceDue = Math.max(0, Math.round((chargesTotal - credits) * 100) / 100);

  if (balanceDue > 0 && !hasOtaCollect) {
    return {
      ok: false,
      message: `Balance due ${formatIDR(balanceDue)} must be settled before check-out, or recorded as OTA Collect.`,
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

export async function addCharge(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const reservationId = readText(formData, "reservationId");
  const categoryInput = readText(formData, "category") as ChargeCategory;
  const category = CATEGORIES.includes(categoryInput) ? categoryInput : "OTHER";
  const description = readText(formData, "description");
  const quantity = Math.max(0.01, readNumber(formData, "quantity", 1));
  const unitPrice = Math.max(0, readNumber(formData, "unitPrice", 0));

  if (!reservationId) return { ok: false, message: "Reservation is required." };
  if (!description) return { ok: false, message: "Describe the add-on charge." };
  if (unitPrice <= 0) return { ok: false, message: "Unit price must be greater than zero." };

  const amount = Math.round(quantity * unitPrice * 100) / 100;
  const tax = addOnTax(amount, {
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
    posted_by: viewer.staff.id,
  });
  if (error) return { ok: false, message: error.message };

  revalidateStay(reservationId);
  return { ok: true, message: `${description} posted to the folio.` };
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

  if (!reservationId) return { ok: false, message: "Reservation is required." };
  if (amount <= 0) return { ok: false, message: "Amount must be greater than zero." };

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
    shift_id: method === "CASH" ? activeShift?.id ?? null : null,
    method,
    amount,
    reference: reference || null,
    notes: notes || null,
    received_by: viewer.staff.id,
  });
  if (error) return { ok: false, message: error.message };

  if (method === "OTA_COLLECT") {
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
    message:
      method === "OTA_COLLECT"
        ? `${formatIDR(amount)} recorded as OTA Collect. Receivable added for ${reservationRow.ota_name ?? "OTA"}.`
        : `${formatIDR(amount)} recorded via ${method.replaceAll("_", " ")}.`,
  };
}
