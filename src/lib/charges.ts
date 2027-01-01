import type { TaxMode } from "./types";

export interface ChargeConfig {
  pb1Rate: number;
  serviceChargeEnabled: boolean;
  serviceChargeRate: number;
  taxMode: TaxMode;
}

export interface ChargeBreakdown {
  roomTotal: number;
  serviceCharge: number;
  pb1: number;
  total: number;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * EXCLUSIVE: taxes are added on top of the room rate.
 * INCLUSIVE: the quoted rate already contains service charge + PB1, so they are extracted.
 */
export function computeCharges(
  ratePerNight: number,
  nights: number,
  config: ChargeConfig,
): ChargeBreakdown {
  return computeChargesFromTotal(round2(ratePerNight * nights), config);
}

/**
 * Same split as `computeCharges`, for stays whose nights are priced
 * individually: `grossRoomTotal` is the sum of the nightly rates.
 */
export function computeChargesFromTotal(
  grossRoomTotal: number,
  config: ChargeConfig,
): ChargeBreakdown {
  const gross = round2(grossRoomTotal);
  const scRate = config.serviceChargeEnabled ? config.serviceChargeRate : 0;

  if (config.taxMode === "INCLUSIVE") {
    const divisor = (1 + scRate / 100) * (1 + config.pb1Rate / 100);
    const base = round2(gross / divisor);
    const serviceCharge = round2((base * scRate) / 100);
    const pb1 = round2(((base + serviceCharge) * config.pb1Rate) / 100);
    return { roomTotal: base, serviceCharge, pb1, total: gross };
  }

  const serviceCharge = round2((gross * scRate) / 100);
  const pb1 = round2(((gross + serviceCharge) * config.pb1Rate) / 100);
  return {
    roomTotal: gross,
    serviceCharge,
    pb1,
    total: round2(gross + serviceCharge + pb1),
  };
}

export function addOnTax(amount: number, config: ChargeConfig): number {
  const scRate = config.serviceChargeEnabled ? config.serviceChargeRate : 0;
  const serviceCharge = (amount * scRate) / 100;
  return round2(serviceCharge + ((amount + serviceCharge) * config.pb1Rate) / 100);
}

export function taxBreakdown(amount: number, config: ChargeConfig) {
  const scRate = config.serviceChargeEnabled ? config.serviceChargeRate : 0;
  const serviceCharge = (amount * scRate) / 100;
  const pb1 = ((amount + serviceCharge) * config.pb1Rate) / 100;
  return { serviceCharge: round2(serviceCharge), pb1: round2(pb1) };
}

export function sum(values: number[]): number {
  return round2(values.reduce((acc, value) => acc + value, 0));
}
