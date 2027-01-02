import { formatDate, formatDateTime, formatIDR, formatTime, localDateOf, shiftTypeLabel } from "./format";
import type {
  ChargeCategory,
  EodBundle,
  EodBundleShift,
  FolioCharge,
  NightAudit,
  Shift,
  ShiftCashDrop,
  ShiftCashReference,
  ShiftClosingChecklist,
  ShiftReport,
  ShiftReportCashDrop,
  ShiftReportChecklistItem,
  ShiftReportMethodTotal,
  ShiftReportSalesRow,
  ShiftReportSalesSummary,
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

export interface ShiftPaymentLike {
  method: string;
  amount: number;
  is_refund?: boolean;
}

/**
 * Drawer math shared by the close-shift sheet and `closeShift()`:
 * the cashier keeps `cash_float` as the next shift's modal, and every Rupiah
 * above it goes into the sealed envelope. Refunds paid in cash and mid-shift
 * drops both leave the drawer, so they lower the expectation instead of
 * producing a phantom shortage.
 */
export function buildShiftCashReference(
  shift: Pick<Shift, "id"> & ShiftCashFloat,
  payments: ShiftPaymentLike[],
  cashDrops: { amount: number }[] = [],
): ShiftCashReference {
  const totals = { CASH: 0, QRIS: 0, TRANSFER: 0, EDC: 0, CITY_LEDGER: 0 };
  const refunds = { CASH: 0, QRIS: 0, TRANSFER: 0, EDC: 0, CITY_LEDGER: 0 };
  let refundTotal = 0;

  for (const payment of payments) {
    const amount = Number(payment.amount) || 0;
    const method = payment.method as keyof typeof totals;
    const bucket = method in totals ? method : null;
    if (payment.is_refund) {
      refundTotal += amount;
      if (bucket) refunds[bucket] += amount;
    } else if (bucket) {
      totals[bucket] += amount;
    }
  }

  const cashFloat = shiftCashFloat(shift);
  const systemCashSales = roundMoney(totals.CASH);
  const cashRefunds = roundMoney(refunds.CASH);
  const midShiftDrops = roundMoney(cashDrops.reduce((total, drop) => total + (Number(drop.amount) || 0), 0));
  const netCash = roundMoney(systemCashSales - cashRefunds - midShiftDrops);

  return {
    shiftId: shift.id,
    cashFloat,
    systemCashSales,
    cashRefunds,
    refundTotal: roundMoney(refundTotal),
    midShiftDrops,
    expectedDrawerTotal: roundMoney(cashFloat + netCash),
    targetDeposit: Math.max(0, netCash),
    nonCash: {
      QRIS: roundMoney(totals.QRIS),
      TRANSFER: roundMoney(totals.TRANSFER),
      EDC: roundMoney(totals.EDC),
      CITY_LEDGER: roundMoney(totals.CITY_LEDGER),
    },
    paymentCount: payments.length,
  };
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Tunai",
  QRIS: "QRIS",
  TRANSFER: "Transfer Bank",
  EDC: "Kartu EDC",
  CITY_LEDGER: "City Ledger",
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

/** Cashier report always recaps the five sales channels, even at zero. */
export const SHIFT_REPORT_CORE_METHODS = ["CASH", "QRIS", "TRANSFER", "EDC", "CITY_LEDGER"];

export const CHARGE_CATEGORY_LABELS: Record<ChargeCategory, string> = {
  ROOM: "Kamar (Room)",
  EXTRA_BED: "Extra Bed",
  EARLY_CHECKOUT: "Early Check-out",
  LATE_CHECKOUT: "Late Check-out",
  FNB: "Food & Beverage",
  MINIBAR: "Minibar",
  LAUNDRY: "Laundry",
  OTHER: "Lainnya",
};

/** Mandatory 5-point Front Office closing SOP, in the order the cashier signs it. */
export const SHIFT_CLOSING_CHECKLIST: { key: string; label: string }[] = [
  {
    key: "sales_summary",
    label:
      "Seluruh transaksi tamu pada shift berjalan sudah ter-posting dan sesuai dengan Sales Summary.",
  },
  {
    key: "edc_settlement",
    label: "Mesin EDC sudah di-settlement dan totalnya cocok dengan Cashier Summary.",
  },
  {
    key: "cash_float",
    label: "Uang fisik tunai sesuai sistem dan uang modal (cash float) sudah dipisahkan dengan benar.",
  },
  {
    key: "remittance_envelope",
    label:
      "Amplop setoran (remittance envelope) sudah tersegel, ditandatangani, dan dimasukkan ke drop box.",
  },
  {
    key: "logout_ready",
    label: "Akun kasir siap di-close shift dan logout.",
  },
];

export function closingChecklistItems(
  checklist: ShiftClosingChecklist | null | undefined,
): ShiftReportChecklistItem[] {
  const stored = checklist?.items ?? {};
  return SHIFT_CLOSING_CHECKLIST.map((item) => ({
    key: item.key,
    label: item.label,
    checked: stored[item.key] === true,
  }));
}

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

/** Non-voided charges grouped per category; voids and rebates summarised separately. */
export function buildShiftSalesSummary(charges: FolioCharge[]): ShiftReportSalesSummary {
  const rows = new Map<ChargeCategory, ShiftReportSalesRow>();
  let voidCount = 0;
  let voidTotal = 0;
  let rebateCount = 0;
  let rebateTotal = 0;

  for (const charge of charges) {
    const net = Number(charge.amount) || 0;
    const tax = Number(charge.tax_amount) || 0;
    if (charge.is_voided) {
      voidCount += 1;
      voidTotal = roundMoney(voidTotal + net + tax);
      continue;
    }
    if (charge.is_rebate) {
      rebateCount += 1;
      rebateTotal = roundMoney(rebateTotal + net + tax);
    }
    const entry =
      rows.get(charge.category) ??
      {
        category: charge.category,
        label: CHARGE_CATEGORY_LABELS[charge.category] ?? charge.category,
        count: 0,
        net: 0,
        tax: 0,
        gross: 0,
      };
    entry.count += 1;
    entry.net = roundMoney(entry.net + net);
    entry.tax = roundMoney(entry.tax + tax);
    entry.gross = roundMoney(entry.gross + net + tax);
    rows.set(charge.category, entry);
  }

  const list = [...rows.values()].sort(
    (a, b) => Math.abs(b.gross) - Math.abs(a.gross) || a.label.localeCompare(b.label),
  );

  return {
    rows: list,
    netTotal: roundMoney(list.reduce((total, row) => total + row.net, 0)),
    taxTotal: roundMoney(list.reduce((total, row) => total + row.tax, 0)),
    grossTotal: roundMoney(list.reduce((total, row) => total + row.gross, 0)),
    voidRebate: { voidCount, voidTotal, rebateCount, rebateTotal },
  };
}

function sortMethodTotals(totals: Iterable<ShiftReportMethodTotal>): ShiftReportMethodTotal[] {
  return [...totals].sort((a, b) => {
    const aCore = SHIFT_REPORT_CORE_METHODS.indexOf(a.method);
    const bCore = SHIFT_REPORT_CORE_METHODS.indexOf(b.method);
    if (aCore !== bCore) {
      if (aCore === -1) return 1;
      if (bCore === -1) return -1;
      return aCore - bCore;
    }
    return b.subtotal - a.subtotal;
  });
}

function emptyMethodTotal(method: string, label?: string): ShiftReportMethodTotal {
  return {
    method,
    label: label || paymentMethodLabel(method),
    count: 0,
    subtotal: 0,
    refundCount: 0,
    refundSubtotal: 0,
    net: 0,
  };
}

/** Gross inflow and refund outflow rolled per payment method. */
export function buildMethodTotals(transactions: ShiftReportTransaction[]): ShiftReportMethodTotal[] {
  const totals = new Map<string, ShiftReportMethodTotal>();
  for (const method of SHIFT_REPORT_CORE_METHODS) {
    totals.set(method, emptyMethodTotal(method));
  }
  for (const transaction of transactions) {
    const entry = totals.get(transaction.method) ?? emptyMethodTotal(transaction.method, transaction.methodLabel);
    if (transaction.isRefund) {
      entry.refundCount += 1;
      entry.refundSubtotal = roundMoney(entry.refundSubtotal + transaction.amount);
    } else {
      entry.count += 1;
      entry.subtotal = roundMoney(entry.subtotal + transaction.amount);
    }
    entry.net = roundMoney(entry.subtotal - entry.refundSubtotal);
    totals.set(transaction.method, entry);
  }
  return sortMethodTotals(totals.values());
}

export function toShiftReportCashDrop(drop: ShiftCashDrop): ShiftReportCashDrop {
  return {
    id: drop.id,
    amount: roundMoney(Number(drop.amount) || 0),
    envelopeNumber: drop.envelope_number,
    witnessName: drop.witness_name,
    notes: drop.notes,
    createdAt: drop.created_at,
  };
}

export function buildShiftReport(input: {
  propertyName: string;
  propertyTimezone: string;
  shift: Shift;
  cashierName: string;
  transactions: ShiftReportTransaction[];
  charges?: FolioCharge[];
  cashDrops?: ShiftCashDrop[];
}): ShiftReport {
  const { propertyName, propertyTimezone, shift, cashierName } = input;
  // Income audit reads the shift chronologically, oldest transaction first.
  const transactions = [...input.transactions].sort((a, b) =>
    (a.createdAt ?? "").localeCompare(b.createdAt ?? ""),
  );

  const methods = buildMethodTotals(transactions);
  const totalsOf = (method: string) => methods.find((entry) => entry.method === method);
  const cashMethod = totalsOf("CASH");

  const cashFloat = shiftCashFloat(shift);
  const cashSales = roundMoney(cashMethod?.subtotal ?? 0);
  const cashRefunds = roundMoney(cashMethod?.refundSubtotal ?? 0);
  const refundTotal = roundMoney(methods.reduce((total, entry) => total + entry.refundSubtotal, 0));
  const cashDrops = (input.cashDrops ?? []).map(toShiftReportCashDrop);
  const midShiftDrops = roundMoney(
    cashDrops.length > 0
      ? cashDrops.reduce((total, drop) => total + drop.amount, 0)
      : Number(shift.cash_drop_total ?? 0),
  );

  // A closed shift already persisted the drawer expectation at close time; an
  // open shift is still tracked live by the same formula the drawer uses.
  const expectedDrawerTotal =
    shift.expected_cash !== null && shift.expected_cash !== undefined
      ? roundMoney(Number(shift.expected_cash))
      : roundMoney(cashFloat + cashSales - cashRefunds - midShiftDrops);
  const actualCash =
    shift.actual_cash === null || shift.actual_cash === undefined
      ? null
      : roundMoney(Number(shift.actual_cash));
  const variance =
    shift.variance_amount !== null && shift.variance_amount !== undefined
      ? roundMoney(Number(shift.variance_amount))
      : shift.variance !== null && shift.variance !== undefined
        ? roundMoney(Number(shift.variance))
        : actualCash === null
          ? null
          : roundMoney(actualCash - expectedDrawerTotal);
  const expectedRemittance = roundMoney(Math.max(0, cashSales - cashRefunds - midShiftDrops));
  // Only a closed shift owns a persisted envelope amount; an open shift keeps
  // showing what the drawer will hand over once it is counted.
  const remittance = roundMoney(
    shift.closed_at
      ? (shift.remittance_amount ?? shift.cash_drop ?? expectedRemittance)
      : expectedRemittance,
  );
  const checklist = closingChecklistItems(shift.closing_checklist);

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
      systemCashSales: cashSales,
      expectedDrawerTotal,
      actualCash,
      targetDeposit: remittance,
      variance,
      cashRefunds,
      midShiftDrops,
      remittance,
    },
    methods,
    transactions,
    transactionCount: transactions.filter((transaction) => !transaction.isRefund).length,
    transactionTotal: roundMoney(
      transactions.filter((transaction) => !transaction.isRefund).reduce((total, item) => total + item.amount, 0),
    ),
    sales: buildShiftSalesSummary(input.charges ?? []),
    cashDrops,
    cashDropTotal: midShiftDrops,
    refundTotal,
    cityLedgerTotal: roundMoney(totalsOf("CITY_LEDGER")?.net ?? 0),
    varianceNote: shift.variance_note ?? null,
    checklist,
    checklistComplete: checklist.every((item) => item.checked),
  };
}

/**
 * Night Audit End-of-Day bundle: every shift of one business date rolled into a
 * single Accounting-ready document, with the per-shift breakdown kept underneath.
 */
export function buildEodBundle(input: {
  propertyName: string;
  propertyTimezone: string;
  businessDate: string;
  shifts: {
    shift: Shift;
    cashierName: string;
    transactions: ShiftReportTransaction[];
    charges: FolioCharge[];
    cashDrops: ShiftCashDrop[];
  }[];
  nightAudit?: NightAudit | null;
}): EodBundle {
  const reports = input.shifts.map((entry) =>
    buildShiftReport({
      propertyName: input.propertyName,
      propertyTimezone: input.propertyTimezone,
      shift: entry.shift,
      cashierName: entry.cashierName,
      transactions: entry.transactions,
      charges: entry.charges,
      cashDrops: entry.cashDrops,
    }),
  );

  const allCharges = input.shifts.flatMap((entry) => entry.charges);
  const allTransactions = input.shifts.flatMap((entry) => entry.transactions);

  const shifts: EodBundleShift[] = reports.map((report) => ({
    shiftId: report.shiftId,
    shiftLabel: report.shiftLabel,
    cashierName: report.cashierName,
    status: report.status,
    openedAt: report.openedAt,
    closedAt: report.closedAt,
    methods: report.methods,
    reconciliation: report.reconciliation,
    cashDrops: report.cashDrops,
    cashDropTotal: report.cashDropTotal,
    varianceNote: report.varianceNote,
  }));

  const sumOf = (pick: (report: ShiftReport) => number) =>
    roundMoney(reports.reduce((total, report) => total + pick(report), 0));
  const countedShifts = reports.filter((report) => report.reconciliation.actualCash !== null);

  return {
    propertyName: input.propertyName,
    propertyTimezone: input.propertyTimezone,
    businessDate: input.businessDate,
    sales: buildShiftSalesSummary(allCharges),
    methods: buildMethodTotals(allTransactions),
    reconciliation: {
      cashFloat: sumOf((report) => report.reconciliation.cashFloat),
      cashSales: sumOf((report) => report.reconciliation.systemCashSales),
      cashRefunds: sumOf((report) => report.reconciliation.cashRefunds),
      midShiftDrops: sumOf((report) => report.reconciliation.midShiftDrops),
      expectedDrawerTotal: sumOf((report) => report.reconciliation.expectedDrawerTotal),
      actualCash:
        countedShifts.length > 0
          ? roundMoney(
              countedShifts.reduce(
                (total, report) => total + (report.reconciliation.actualCash ?? 0),
                0,
              ),
            )
          : null,
      remittance: sumOf((report) => report.reconciliation.remittance),
      variance:
        countedShifts.length > 0
          ? roundMoney(
              countedShifts.reduce(
                (total, report) => total + (report.reconciliation.variance ?? 0),
                0,
              ),
            )
          : null,
    },
    shifts,
    nightAudit: input.nightAudit ?? null,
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
