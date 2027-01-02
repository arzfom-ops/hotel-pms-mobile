"use server";

import { revalidatePath } from "next/cache";
import { addDays, detectShiftType, formatDate, formatIDR, todayInTz } from "@/lib/format";
import { getViewer } from "@/lib/auth";
import { getEodBundle, getShiftCashReference, getShiftReport } from "@/lib/data";
import { can } from "@/lib/permissions";
import { balanceDueOf, chargesTotalOfRows, creditTotals } from "@/lib/folio";
import { buildShiftCashReference, SHIFT_CLOSING_CHECKLIST } from "@/lib/shift";
import type { EodBundle, Shift, ShiftCashReference, ShiftReport, ShiftType } from "@/lib/types";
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

export async function getEodBundleAction(businessDate: string): Promise<EodBundle | null> {
  const viewer = await getViewer();
  if (!viewer) return null;
  if (
    !viewer.isDemo &&
    !viewer.role.is_system_owner &&
    !can(viewer.permissions, "finance") &&
    !can(viewer.permissions, "night_audit") &&
    !can(viewer.permissions, "reports.export")
  ) {
    return null;
  }
  return getEodBundle(viewer, businessDate);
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

export async function recordCashDrop(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const shiftId = readText(formData, "shiftId");
  const amount = Math.round(readNumber(formData, "amount", 0) * 100) / 100;
  const envelopeNumber = readText(formData, "envelopeNumber");
  const witnessName = readText(formData, "witnessName");
  const notes = readText(formData, "notes");

  if (!shiftId) return { ok: false, message: "Shift tidak ditemukan." };
  if (amount <= 0) return { ok: false, message: "Nominal cash drop harus lebih besar dari nol." };

  const { data: shiftRow } = await supabase
    .from("shifts")
    .select("*")
    .eq("id", shiftId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!shiftRow) return { ok: false, message: "Shift tidak ditemukan." };
  const shift = shiftRow as Shift;
  if (shift.status !== "OPEN") return { ok: false, message: "Shift sudah ditutup." };

  const [{ data: paymentRows }, { data: dropRows }] = await Promise.all([
    supabase.from("payments").select("method, amount, is_refund").eq("shift_id", shiftId),
    supabase.from("shift_cash_drops").select("id, amount").eq("shift_id", shiftId),
  ]);
  const drops = (dropRows ?? []) as { id: string; amount: number }[];
  const reference = buildShiftCashReference(
    shift,
    (paymentRows ?? []) as { method: string; amount: number; is_refund?: boolean }[],
    drops,
  );

  if (amount > reference.expectedDrawerTotal) {
    return {
      ok: false,
      message: `Nominal melebihi uang yang seharusnya ada di laci (${formatIDR(reference.expectedDrawerTotal)}).`,
    };
  }

  const { error } = await supabase.from("shift_cash_drops").insert({
    property_id: viewer.property.id,
    shift_id: shiftId,
    amount,
    envelope_number: envelopeNumber || null,
    notes: notes || null,
    dropped_by: viewer.staff.id,
    witness_name: witnessName || null,
  });
  if (error) {
    if (error.message.includes("shift_cash_drops") || error.code === "42P01") {
      return {
        ok: false,
        message: "Tabel cash drop belum tersedia. Terapkan migrasi 0026 lalu coba lagi.",
      };
    }
    return { ok: false, message: error.message };
  }

  // `cash_drop_total` is a denormalised snapshot for the close-shift sheet and
  // the printed Cashier Summary; the drop table stays the source of truth.
  const cashDropTotal = Math.round((reference.midShiftDrops + amount) * 100) / 100;
  await supabase
    .from("shifts")
    .update({ cash_drop_total: cashDropTotal })
    .eq("id", shiftId)
    .eq("property_id", viewer.property.id);

  revalidateFinance();
  return {
    ok: true,
    message: `Cash drop ${formatIDR(amount)} tercatat${
      envelopeNumber ? ` (amplop ${envelopeNumber})` : ""
    }. Total drop shift ini ${formatIDR(cashDropTotal)}.`,
  };
}

export async function closeShift(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("finance");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const shiftId = readText(formData, "shiftId");
  const closingNotes = readText(formData, "closingNotes");
  const varianceNote = readText(formData, "varianceNote");

  if (!shiftId) return { ok: false, message: "Shift not found." };

  // Hospitality SOP: the five closing checks are mandatory, never advisory.
  const checklistItems = Object.fromEntries(
    SHIFT_CLOSING_CHECKLIST.map((item) => [item.key, formData.get(`checklist_${item.key}`) === "on"]),
  );
  const unchecked = SHIFT_CLOSING_CHECKLIST.filter((item) => !checklistItems[item.key]);
  if (unchecked.length > 0) {
    return {
      ok: false,
      message: `Checklist SOP belum lengkap (${unchecked.length} poin). Semua 5 poin wajib dicentang sebelum tutup shift.`,
    };
  }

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

  const [{ data: paymentRows }, { data: dropRows }] = await Promise.all([
    supabase.from("payments").select("method, amount, is_refund").eq("shift_id", shiftId),
    supabase.from("shift_cash_drops").select("amount").eq("shift_id", shiftId),
  ]);

  const reference = buildShiftCashReference(
    shift as Pick<Shift, "id" | "cash_float" | "opening_cash">,
    (paymentRows ?? []) as { method: string; amount: number; is_refund?: boolean }[],
    (dropRows ?? []) as { amount: number }[],
  );

  // Modal Awal stays in the drawer for the next shift, everything above it goes
  // into the sealed remittance envelope.
  const requestedFloat = formData.has("cashFloatRetained")
    ? Math.max(0, roundMoney(readNumber(formData, "cashFloatRetained", reference.cashFloat)))
    : reference.cashFloat;
  const cashFloatRetained = Math.min(requestedFloat, actualCash);
  const expectedCash = reference.expectedDrawerTotal;
  const remittance = Math.max(0, roundMoney(actualCash - cashFloatRetained));
  const variance = roundMoney(actualCash - expectedCash);

  if (Math.abs(variance) > 0.005 && !varianceNote) {
    return {
      ok: false,
      message: `Selisih ${formatIDR(Math.abs(variance))} (${
        variance > 0 ? "Over" : "Short"
      }) wajib diberi Alasan Selisih sebelum shift ditutup.`,
    };
  }

  const { error } = await supabase
    .from("shifts")
    .update({
      closed_at: new Date().toISOString(),
      expected_cash: expectedCash,
      actual_cash: actualCash,
      cash_drop: remittance,
      cash_float_retained: cashFloatRetained,
      remittance_amount: remittance,
      cash_drop_total: reference.midShiftDrops,
      expected_qris: reference.nonCash.QRIS,
      expected_transfer: reference.nonCash.TRANSFER,
      expected_edc: reference.nonCash.EDC,
      variance,
      variance_amount: variance,
      variance_note: varianceNote || null,
      closing_checklist: {
        items: checklistItems,
        all_checked: true,
        submitted_at: new Date().toISOString(),
      },
      denominations: usesDenominations ? { counts, coins, total: actualCash } : { total: actualCash },
      status: "PENDING_VERIFICATION",
      closing_notes: closingNotes || null,
    })
    .eq("id", shiftId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateFinance();
  const varianceLabel =
    Math.abs(variance) < 0.005
      ? "selisih Rp 0"
      : `${variance > 0 ? "over" : "short"} ${formatIDR(Math.abs(variance))}`;
  return {
    ok: true,
    message: `Shift closed. Modal ${formatIDR(cashFloatRetained)} tetap di laci, setoran ${formatIDR(
      remittance,
    )} ke Finance (${varianceLabel}).`,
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
  const method = ["CASH", "TRANSFER", "QRIS", "EDC", "CITY_LEDGER"].includes(methodInput)
    ? methodInput
    : "CASH";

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
