"use server";

import { revalidatePath } from "next/cache";
import { addDays, detectShiftType, formatDate, formatIDR, todayInTz } from "@/lib/format";
import { getViewer } from "@/lib/auth";
import { getShiftCashReference, getShiftReport } from "@/lib/data";
import { can } from "@/lib/permissions";
import { balanceDueOf, chargesTotalOfRows, creditTotals } from "@/lib/folio";
import { buildShiftCashReference } from "@/lib/shift";
import type { Shift, ShiftCashReference, ShiftReport, ShiftType } from "@/lib/types";
import { actionContext, readNumber, readText, type ActionState } from "./_context";

const SHIFT_TYPES: ShiftType[] = ["MORNING", "AFTERNOON", "NIGHT", "LONG_SHIFT"];
const DENOMINATION_VALUES = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500];

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function revalidateFinance() {
  revalidatePath("/finance");
  revalidatePath("/dashboard");
  revalidatePath("/rooms");
  revalidatePath("/reports");
  revalidatePath("/reservations", "layout");
}

export async function getShiftCashReferenceAction(shiftId: string): Promise<ShiftCashReference | null> {
  const viewer = await getViewer();
  if (!viewer) return null;
  if (
    !viewer.isDemo &&
    !viewer.role.is_system_owner &&
    !can(viewer.permissions, "fo.actions") &&
    !can(viewer.permissions, "finance")
  ) {
    return null;
  }
  return getShiftCashReference(viewer, shiftId || undefined);
}

export async function getShiftReportAction(shiftId: string): Promise<ShiftReport | null> {
  const viewer = await getViewer();
  if (!viewer) return null;
  if (
    !viewer.isDemo &&
    !viewer.role.is_system_owner &&
    !can(viewer.permissions, "fo.actions") &&
    !can(viewer.permissions, "finance")
  ) {
    return null;
  }
  return getShiftReport(viewer, shiftId);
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

  const cashFloat = Math.max(0, readNumber(formData, "cashFloat", 0));
  const shiftTypeInput = readText(formData, "shiftType") as ShiftType;
  const shiftType = SHIFT_TYPES.includes(shiftTypeInput)
    ? shiftTypeInput
    : detectShiftType(viewer.property.timezone);
  const businessDate =
    viewer.property.current_business_date || todayInTz(viewer.property.timezone);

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
    opening_cash: cashFloat,
    cash_float: cashFloat,
    cash_drop: 0,
    shift_type: shiftType,
    business_date: businessDate,
    denominations: {},
    status: "OPEN",
  });
  if (error) return { ok: false, message: error.message };

  revalidateFinance();
  return { ok: true, message: `Shift opened with ${formatIDR(cashFloat)} petty cash float.` };
}

export async function closeShift(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("finance");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const shiftId = readText(formData, "shiftId");
  const closingNotes = readText(formData, "closingNotes");

  if (!shiftId) return { ok: false, message: "Shift not found." };

  const { data: shift } = await supabase
    .from("shifts")
    .select("*")
    .eq("id", shiftId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!shift) return { ok: false, message: "Shift not found." };
  if (shift.status !== "OPEN") return { ok: false, message: "This shift is already closed." };

  const counts: Record<string, number> = {};
  let countedTotal = 0;
  for (const value of DENOMINATION_VALUES) {
    const quantity = Math.max(0, Math.floor(readNumber(formData, `denom_${value}`, 0)));
    counts[String(value)] = quantity;
    countedTotal += value * quantity;
  }
  const coins = Math.max(0, readNumber(formData, "coins", 0));
  const countedCash = roundMoney(countedTotal + coins);
  // Fast count mode posts the drawer total directly; the optional denomination
  // calculator only refines the same number, so neither path is required.
  const postedCash = formData.has("actualCash")
    ? Math.max(0, roundMoney(readNumber(formData, "actualCash", 0)))
    : 0;
  const actualCash = postedCash > 0 ? postedCash : countedCash;
  const usesDenominations = countedCash > 0;

  const { data: paymentRows } = await supabase
    .from("payments")
    .select("method, amount")
    .eq("shift_id", shiftId);

  const reference = buildShiftCashReference(
    shift as Pick<Shift, "id" | "cash_float" | "opening_cash">,
    (paymentRows ?? []) as { method: string; amount: number }[],
  );

  const cashFloat = reference.cashFloat;
  const expectedCash = reference.expectedDrawerTotal;
  const cashDrop = Math.max(0, roundMoney(actualCash - cashFloat));
  const variance = roundMoney(actualCash - expectedCash);

  const { error } = await supabase
    .from("shifts")
    .update({
      closed_at: new Date().toISOString(),
      expected_cash: expectedCash,
      actual_cash: actualCash,
      cash_drop: cashDrop,
      expected_qris: reference.nonCash.QRIS,
      expected_transfer: reference.nonCash.TRANSFER,
      expected_edc: reference.nonCash.EDC,
      variance,
      denominations: usesDenominations ? { counts, coins, total: actualCash } : { total: actualCash },
      status: "PENDING_VERIFICATION",
      closing_notes: closingNotes || null,
    })
    .eq("id", shiftId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateFinance();
  return {
    ok: true,
    message: `Shift closed. Cash drop ${formatIDR(cashDrop)} sent to Finance for verification.`,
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
    supabase.from("folio_charges").select("amount, tax_amount, is_voided").eq("reservation_id", reservationId),
    supabase.from("payments").select("method, amount").eq("reservation_id", reservationId),
  ]);
  const chargesTotal = chargesTotalOfRows(chargeRows ?? []);
  const credits = creditTotals(paymentRows ?? []).credits;
  const balanceDue = balanceDueOf(chargesTotal, credits);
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
    shift_id: activeShift?.id ?? null,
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
