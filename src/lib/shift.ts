import { formatDate, formatIDR, shiftTypeLabel } from "./format";
import type { Shift, ShiftType } from "./types";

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

export function shiftCashFloat(shift: Shift): number {
  return Number(shift.cash_float) || Number(shift.opening_cash) || 0;
}

export function shiftCashSales(shift: Shift): number {
  return Math.max(0, Number(shift.expected_cash ?? 0) - shiftCashFloat(shift));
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
