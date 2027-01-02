import type { PaymentMethod } from "./types";

export interface PaymentLike {
  method: string;
  amount: number;
  /** Money returned to the guest: an outflow that lowers the folio credits. */
  is_refund?: boolean;
}

export interface CreditTotals {
  depositLiability: number;
  paymentsReceived: number;
  credits: number;
  hasOtaCollect: boolean;
}

// Methods that reduce a folio balance. EDC is a first-class card-terminal
// collection and must be counted like cash / QRIS / transfer. CITY_LEDGER is a
// company / corporate / OTA AR settlement that Finance collects later.
export const CREDIT_METHODS: ReadonlySet<string> = new Set<string>([
  "CASH",
  "TRANSFER",
  "QRIS",
  "EDC",
  "CITY_LEDGER",
  "OTA_COLLECT",
]);

const round2 = (value: number) => Math.round(value * 100) / 100;

export function creditTotals(payments: PaymentLike[]): CreditTotals {
  let depositLiability = 0;
  let paymentsReceived = 0;
  let hasOtaCollect = false;

  for (const payment of payments) {
    const amount = Number(payment.amount) || 0;
    const refund = payment.is_refund === true;
    if (payment.method === "DEPOSIT") {
      depositLiability += refund ? -amount : amount;
    } else if (payment.method === "DEPOSIT_REFUND") {
      depositLiability -= amount;
    } else if (CREDIT_METHODS.has(payment.method)) {
      paymentsReceived += refund ? -amount : amount;
    }
    if (payment.method === "OTA_COLLECT") hasOtaCollect = true;
  }

  return {
    depositLiability: round2(depositLiability),
    paymentsReceived: round2(paymentsReceived),
    credits: round2(depositLiability + paymentsReceived),
    hasOtaCollect,
  };
}

export function balanceDueOf(chargesTotal: number, credits: number): number {
  return Math.max(0, round2(chargesTotal - credits));
}

/**
 * Net charge total. Voided rows are kept in the ledger for the audit trail but
 * never move a balance, and rebate rows already carry a negative amount.
 */
export function chargesTotalOfRows(
  charges: { amount: number; tax_amount: number | null; is_voided?: boolean }[],
): number {
  return round2(
    charges
      .filter((charge) => !charge.is_voided)
      .reduce((total, charge) => total + Number(charge.amount) + Number(charge.tax_amount ?? 0), 0),
  );
}

export function isCreditMethod(method: PaymentMethod | string): boolean {
  return CREDIT_METHODS.has(method);
}
