"use server";

import { revalidatePath } from "next/cache";
import { formatIDR } from "@/lib/format";
import { actionContext, readNumber, readText, type ActionState } from "./_context";

function revalidateFinance() {
  revalidatePath("/finance");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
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
