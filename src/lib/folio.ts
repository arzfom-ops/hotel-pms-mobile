import type { PaymentMethod } from "./types";

export interface PaymentLike {
  method: string;
  amount: number;
}

export interface CreditTotals {
  depositLiability: number;
  paymentsReceived: number;
  credits: number;
  hasOtaCollect: boolean;
}

// Methods that reduce a folio balance. EDC is a first-class card-terminal
// collection and must be counted like cash / QRIS / transfer.
export const CREDIT_METHODS: ReadonlySet<string> = new Set<string>([
  "CASH",
  "TRANSFER",
  "QRIS",
  "EDC",
  "OTA_COLLECT",
]);

const round2 = (value: number) => Math.round(value * 100) / 100;

export function creditTotals(payments: PaymentLike[]): CreditTotals {
  let depositLiability = 0;
  let paymentsReceived = 0;
  let hasOtaCollect = false;

  for (const payment of payments) {
    const amount = Number(payment.amount) || 0;
    if (payment.method === "DEPOSIT") depositLiability += amount;
    else if (payment.method === "DEPOSIT_REFUND") depositLiability -= amount;
    else if (CREDIT_METHODS.has(payment.method)) paymentsReceived += amount;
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

export function chargesTotalOfRows(
  charges: { amount: number; tax_amount: number | null }[],
): number {
  return round2(
    charges.reduce((total, charge) => total + Number(charge.amount) + Number(charge.tax_amount ?? 0), 0),
  );
}

export function isCreditMethod(method: PaymentMethod | string): boolean {
  return CREDIT_METHODS.has(method);
}
