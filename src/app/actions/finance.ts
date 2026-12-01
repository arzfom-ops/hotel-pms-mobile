"use server";

import { revalidatePath } from "next/cache";
import { addDays, formatDate, formatIDR, todayInTz } from "@/lib/format";
import { can } from "@/lib/permissions";
import { actionContext, readNumber, readText, type ActionState } from "./_context";

function revalidateFinance() {
  revalidatePath("/finance");
  revalidatePath("/dashboard");
  revalidatePath("/rooms");
  revalidatePath("/reports");
}

export async function runNightAudit(_prev: ActionState, _formData: FormData): Promise<ActionState> {
  void _prev;
  void _formData;
  const ctx = await actionContext("night_audit");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const businessDate =
    viewer.property.current_business_date || todayInTz(viewer.property.timezone);

  const { data, error } = await supabase.rpc("run_night_audit");
  if (error) {
    if (error.message.includes("NIGHT_AUDIT_ALREADY_RUN")) {
      return { ok: false, message: "Night Audit untuk tanggal buku ini sudah dijalankan." };
    }
    if (error.message.includes("FORBIDDEN")) {
      return { ok: false, message: "Role Anda tidak memiliki izin Night Audit." };
    }
    return { ok: false, message: error.message };
  }

  const snapshot = (data ?? {}) as { rooms_posted?: number; no_shows_marked?: number };
  revalidateFinance();
  return {
    ok: true,
    message: `Night Audit ${formatDate(businessDate)} selesai. ${snapshot.rooms_posted ?? 0} kamar diposting, ${
      snapshot.no_shows_marked ?? 0
    } no-show. Buku maju ke ${formatDate(addDays(businessDate, 1))}.`,
  };
}

export async function markNoShow(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("night_audit");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const reservationId = readText(formData, "reservationId");
  if (!reservationId) return { ok: false, message: "Reservasi tidak ditemukan." };

  const { data: reservation } = await supabase
    .from("reservations")
    .select("id, code, status, check_in")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservation) return { ok: false, message: "Reservasi tidak ditemukan." };
  if (reservation.status !== "CONFIRMED") {
    return { ok: false, message: "Hanya reservasi CONFIRMED yang dapat ditandai no-show." };
  }

  const businessDate =
    viewer.property.current_business_date || todayInTz(viewer.property.timezone);
  if ((reservation.check_in as string) > businessDate) {
    return { ok: false, message: "Tanggal kedatangan belum tiba." };
  }

  const { error } = await supabase
    .from("reservations")
    .update({ status: "NO_SHOW" })
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateFinance();
  return { ok: true, message: `${reservation.code} ditandai NO_SHOW.` };
}

export async function openShift(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("finance");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const openingCash = Math.max(0, readNumber(formData, "openingCash", 0));

  const { data: existing } = await supabase
    .from("shifts")
    .select("id")
    .eq("property_id", viewer.property.id)
    .eq("status", "OPEN")
    .maybeSingle();
  if (existing) return { ok: false, message: "A shift is already open. Close it before opening a new one." };

  const { error } = await supabase.from("shifts").insert({
    property_id: viewer.property.id,
    opened_by: viewer.staff.id,
    opened_at: new Date().toISOString(),
    opening_cash: openingCash,
    status: "OPEN",
  });
  if (error) return { ok: false, message: error.message };

  revalidateFinance();
  return { ok: true, message: `Shift opened with ${formatIDR(openingCash)} opening cash.` };
}

export async function closeShift(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("finance");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const shiftId = readText(formData, "shiftId");
  const actualCash = readNumber(formData, "actualCash", 0);
  const closingNotes = readText(formData, "closingNotes");

  if (!shiftId) return { ok: false, message: "Shift not found." };
  if (actualCash < 0) return { ok: false, message: "Actual cash cannot be negative." };

  const { data: shift } = await supabase
    .from("shifts")
    .select("*")
    .eq("id", shiftId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!shift) return { ok: false, message: "Shift not found." };
  if (shift.status !== "OPEN") return { ok: false, message: "This shift is already closed." };

  const { data: cashPayments } = await supabase
    .from("payments")
    .select("amount")
    .eq("shift_id", shiftId)
    .eq("method", "CASH");

  const expectedCash =
    Number(shift.opening_cash) +
    (cashPayments ?? []).reduce((total, payment) => total + Number(payment.amount), 0);
  const variance = Math.round((actualCash - expectedCash) * 100) / 100;

  const { error } = await supabase
    .from("shifts")
    .update({
      closed_at: new Date().toISOString(),
      expected_cash: expectedCash,
      actual_cash: actualCash,
      variance,
      status: "PENDING_VERIFICATION",
      closing_notes: closingNotes || null,
    })
    .eq("id", shiftId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateFinance();
  return {
    ok: true,
    message: "Shift closed and sent to Finance for verification. Cash count stays blind to the next shift.",
  };
}

export async function verifyShift(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("finance.verify");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const shiftId = readText(formData, "shiftId");
  const auditNotes = readText(formData, "auditNotes");
  if (!shiftId) return { ok: false, message: "Shift not found." };

  const { data: shift } = await supabase
    .from("shifts")
    .select("*")
    .eq("id", shiftId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!shift) return { ok: false, message: "Shift not found." };
  if (shift.status !== "PENDING_VERIFICATION") {
    return { ok: false, message: "Only shifts pending verification can be verified." };
  }

  const { error } = await supabase
    .from("shifts")
    .update({
      status: "VERIFIED",
      verified_by: viewer.staff.id,
      verified_at: new Date().toISOString(),
      audit_notes: auditNotes || null,
    })
    .eq("id", shiftId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateFinance();
  return { ok: true, message: "Shift verified. Audit note saved." };
}

export async function settleReceivable(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("finance.verify");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const receivableId = readText(formData, "receivableId");
  const bankReference = readText(formData, "bankReference");
  if (!receivableId) return { ok: false, message: "Receivable not found." };
  if (!bankReference) return { ok: false, message: "Bank reference is required to settle." };

  const { data: receivable } = await supabase
    .from("ota_receivables")
    .select("id, amount, status")
    .eq("id", receivableId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!receivable) return { ok: false, message: "Receivable not found." };
  if (receivable.status === "SETTLED") return { ok: false, message: "Already settled." };

  const { error } = await supabase
    .from("ota_receivables")
    .update({
      status: "SETTLED",
      bank_reference: bankReference,
      settled_at: new Date().toISOString(),
    })
    .eq("id", receivableId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateFinance();
  return { ok: true, message: `${formatIDR(Number(receivable.amount))} marked settled (${bankReference}).` };
}

export async function recordHangingPayment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  if (
    !viewer.role.is_system_owner &&
    !can(viewer.permissions, "finance") &&
    !can(viewer.permissions, "finance.verify")
  ) {
    return { ok: false, message: "Your role cannot settle hanging bills." };
  }

  const reservationId = readText(formData, "reservationId");
  const amount = readNumber(formData, "amount", 0);
  const reference = readText(formData, "reference");
  const notes = readText(formData, "notes");
  const methodInput = readText(formData, "method");
  const method = ["CASH", "TRANSFER", "QRIS"].includes(methodInput) ? methodInput : "CASH";

  if (!reservationId) return { ok: false, message: "Reservation is required." };
  if (amount <= 0) return { ok: false, message: "Amount must be greater than zero." };

  const { data: reservation } = await supabase
    .from("reservations")
    .select("id, code, status")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservation) return { ok: false, message: "Reservation not found." };
  if (reservation.status !== "CHECKED_OUT") {
    return { ok: false, message: "Hanging bills only apply to checked-out reservations." };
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
  for (const payment of paymentRows ?? []) {
    credits += payment.method === "DEPOSIT_REFUND" ? -Number(payment.amount) : Number(payment.amount);
  }
  const balanceDue = Math.round((chargesTotal - credits) * 100) / 100;
  if (balanceDue <= 0) return { ok: false, message: "This reservation is already settled." };
  if (amount > balanceDue + 0.01) {
    return { ok: false, message: `Amount exceeds the outstanding ${formatIDR(balanceDue)}.` };
  }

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
    notes: notes || "Tagihan gantung settlement",
    folio_window: "A",
    business_date: viewer.property.current_business_date,
    received_by: viewer.staff.id,
  });
  if (error) return { ok: false, message: error.message };

  revalidateFinance();
  revalidatePath(`/reservations/${reservationId}`);
  const remaining = Math.round((balanceDue - amount) * 100) / 100;
  return {
    ok: true,
    message:
      remaining > 0
        ? `${formatIDR(amount)} recorded. Remaining hanging bill ${formatIDR(remaining)}.`
        : `${formatIDR(amount)} recorded. ${reservation.code} is fully settled.`,
  };
}
