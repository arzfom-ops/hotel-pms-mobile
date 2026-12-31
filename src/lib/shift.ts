import { formatDate, formatDateTime, formatIDR, formatTime, localDateOf, shiftTypeLabel } from "./format";
import type {
  Shift,
  ShiftCashReference,
  ShiftReport,
  ShiftReportMethodTotal,
  ShiftReportTransaction,
  ShiftStatus,
  ShiftType,
} from "./types";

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

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Tunai",
  QRIS: "QRIS",
  TRANSFER: "Transfer Bank",
  EDC: "Kartu EDC",
  OTA_COLLECT: "OTA Collect",
  DEPOSIT: "Deposit Jaminan",
  DEPOSIT_REFUND: "Pengembalian Deposit",
};

/** Income audit must never crash on a legacy row with a missing/invalid timestamp. */
export function safeFormatDateTime(iso: string | null | undefined, timezone: string): string {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return "—";
  return formatDateTime(iso, timezone);
}

/**
 * Income audit reads one shift, so a bare "10.10" is enough — unless the row was
 * taken on another business date (deposits, night shift after midnight).
 */
export function shiftReportTimeLabel(
  transaction: ShiftReportTransaction,
  businessDate: string,
  timezone: string,
): string {
  if (!transaction.createdAt || Number.isNaN(new Date(transaction.createdAt).getTime())) return "—";
  const time = formatTime(transaction.createdAt, timezone);
  const date = localDateOf(transaction.createdAt, timezone);
  return date === businessDate ? time : `${formatDate(date, timezone)} ${time}`;
}

export function paymentMethodLabel(method: string): string {
  return PAYMENT_METHOD_LABELS[method] ?? method.replaceAll("_", " ");
}

/** Cashier report always recaps the four drawer/channel methods, even at zero. */
export const SHIFT_REPORT_CORE_METHODS = ["CASH", "QRIS", "TRANSFER", "EDC"];

export function shiftStatusLabel(status: ShiftStatus): string {
  switch (status) {
    case "OPEN":
      return "Shift Berjalan";
    case "PENDING_VERIFICATION":
      return "Menunggu Verifikasi Finance";
    case "VERIFIED":
      return "Terverifikasi Finance";
  }
}

export function buildShiftReport(input: {
  propertyName: string;
  propertyTimezone: string;
  shift: Shift;
  cashierName: string;
  transactions: ShiftReportTransaction[];
}): ShiftReport {
  const { propertyName, propertyTimezone, shift, cashierName } = input;
  // Income audit reads the shift chronologically, oldest transaction first.
  const transactions = [...input.transactions].sort((a, b) =>
    (a.createdAt ?? "").localeCompare(b.createdAt ?? ""),
  );

  const totals = new Map<string, ShiftReportMethodTotal>();
  for (const method of SHIFT_REPORT_CORE_METHODS) {
    totals.set(method, { method, label: paymentMethodLabel(method), count: 0, subtotal: 0 });
  }
  for (const transaction of transactions) {
    const entry =
      totals.get(transaction.method) ??
      {
        method: transaction.method,
        label: transaction.methodLabel || paymentMethodLabel(transaction.method),
        count: 0,
        subtotal: 0,
      };
    entry.count += 1;
    entry.subtotal = roundMoney(entry.subtotal + transaction.amount);
    totals.set(transaction.method, entry);
  }
  const methods = [...totals.values()].sort((a, b) => {
    const aCore = SHIFT_REPORT_CORE_METHODS.indexOf(a.method);
    const bCore = SHIFT_REPORT_CORE_METHODS.indexOf(b.method);
    if (aCore !== bCore) {
      if (aCore === -1) return 1;
      if (bCore === -1) return -1;
      return aCore - bCore;
    }
    return b.subtotal - a.subtotal;
  });

  const cashFloat = shiftCashFloat(shift);
  const countedCashSales = roundMoney(
    transactions
      .filter((transaction) => transaction.method === "CASH")
      .reduce((total, transaction) => total + transaction.amount, 0),
  );
  // A closed shift already persisted the drawer expectation at close time.
  const systemCashSales =
    shift.expected_cash !== null && shift.expected_cash !== undefined
      ? Math.max(0, roundMoney(Number(shift.expected_cash) - cashFloat))
      : countedCashSales;
  const expectedDrawerTotal = roundMoney(cashFloat + systemCashSales);
  const actualCash = shift.actual_cash === null || shift.actual_cash === undefined
    ? null
    : roundMoney(Number(shift.actual_cash));
  const variance =
    shift.variance !== null && shift.variance !== undefined
      ? roundMoney(Number(shift.variance))
      : actualCash === null
        ? null
        : roundMoney(actualCash - expectedDrawerTotal);

  return {
    shiftId: shift.id,
    propertyName,
    propertyTimezone,
    cashierName,
    shiftLabel: shiftTypeLabel(shift.shift_type),
    shiftType: shift.shift_type,
    businessDate: shift.business_date ?? shift.opened_at.slice(0, 10),
    openedAt: shift.opened_at,
    closedAt: shift.closed_at,
    status: shift.status,
    notes: shift.closing_notes,
    auditNotes: shift.audit_notes,
    reconciliation: {
      cashFloat,
      systemCashSales,
      expectedDrawerTotal,
      actualCash,
      targetDeposit: shift.closed_at ? roundMoney(Number(shift.cash_drop ?? 0)) : systemCashSales,
      variance,
    },
    methods,
    transactions,
    transactionCount: transactions.length,
    transactionTotal: roundMoney(transactions.reduce((total, item) => total + item.amount, 0)),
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
