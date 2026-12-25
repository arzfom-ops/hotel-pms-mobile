import { formatDate, formatIDR, shiftTypeLabel } from "./format";
import type { Shift, ShiftCashReference, ShiftType } from "./types";

export interface ShiftQuickAccess {
  activeShift: Shift | null;
  cashierName: string;
}

const SHORT_SHIFT_LABELS: Record<ShiftType, string> = {
  MORNING: "Shift Pagi",
  AFTERNOON: "Shift Sore",
  NIGHT: "Shift Malam",
  LONG_SHIFT: "Long Shift",
};

export function shortShiftLabel(type: ShiftType): string {
  return SHORT_SHIFT_LABELS[type];
}

export type ShiftCashFloat = Pick<Shift, "cash_float" | "opening_cash">;

export function shiftCashFloat(shift: ShiftCashFloat): number {
  return Number(shift.cash_float) || Number(shift.opening_cash) || 0;
}

export function shiftCashSales(shift: Shift): number {
  return Math.max(0, Number(shift.expected_cash ?? 0) - shiftCashFloat(shift));
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

// Mirrors the reconciliation in `closeShift()` so the cashier sees exactly the
// numbers the server will persist: the drawer must hold float + cash sales.
export function buildShiftCashReference(
  shift: Pick<Shift, "id"> & ShiftCashFloat,
  payments: { method: string; amount: number }[],
): ShiftCashReference {
  const totals = { CASH: 0, QRIS: 0, TRANSFER: 0, EDC: 0 };
  for (const payment of payments) {
    const method = payment.method as keyof typeof totals;
    if (method in totals) totals[method] += Number(payment.amount) || 0;
  }

  const cashFloat = shiftCashFloat(shift);
  const systemCashSales = roundMoney(totals.CASH);

  return {
    shiftId: shift.id,
    cashFloat,
    systemCashSales,
    expectedDrawerTotal: roundMoney(cashFloat + systemCashSales),
    targetDeposit: systemCashSales,
    nonCash: {
      QRIS: roundMoney(totals.QRIS),
      TRANSFER: roundMoney(totals.TRANSFER),
      EDC: roundMoney(totals.EDC),
    },
    paymentCount: payments.length,
  };
}

export function shiftSummaryText(shift: Shift, propertyName: string, staffName: string): string {
  const cashFloat = shiftCashFloat(shift);
  const actualCash = Number(shift.actual_cash ?? 0);
  const cashSales = shiftCashSales(shift);
  const variance = Number(shift.variance ?? 0);
  const totalRevenue =
    cashSales + Number(shift.expected_qris) + Number(shift.expected_transfer) + Number(shift.expected_edc);
  const businessDate = shift.business_date ?? shift.opened_at.slice(0, 10);
  const varianceLabel =
    variance === 0 ? "Rp 0 (PAS / BALANCED)" : `${variance > 0 ? "+" : "-"} ${formatIDR(Math.abs(variance))}`;
  const statusLabel =
    shift.status === "VERIFIED" ? "VERIFIED (Finance)" : "PENDING VERIFICATION (Finance)";

  return [
    `*SERAH TERIMA SHIFT — ${propertyName}*`,
    `Tanggal Buku: ${formatDate(businessDate)}`,
    `Shift: ${shiftTypeLabel(shift.shift_type)}`,
    `Kasir: ${staffName}`,
    "",
    "*CASH*",
    `Modal Laci (Petty Cash): ${formatIDR(cashFloat)}`,
    `Total Fisik di Laci: ${formatIDR(actualCash)}`,
    `AMPLOP SETORAN FINANCE: ${formatIDR(Number(shift.cash_drop ?? 0))}`,
    `Penjualan Tunai Sistem: ${formatIDR(cashSales)}`,
    `Status Selisih (Variance): ${varianceLabel}`,
    "",
    "*NON-CASH*",
    `QRIS: ${formatIDR(Number(shift.expected_qris))}`,
    `Transfer: ${formatIDR(Number(shift.expected_transfer))}`,
    `EDC: ${formatIDR(Number(shift.expected_edc))}`,
    "",
    `*TOTAL REVENUE SHIFT: ${formatIDR(totalRevenue)}*`,
    `Status: ${statusLabel}`,
  ].join("\n");
}
