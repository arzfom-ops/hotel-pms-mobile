import { eachDate, nightsBetween } from "./format";
import type { NightlyRate } from "./types";

const round2 = (value: number) => Math.round(value * 100) / 100;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface NightlyRateSource {
  check_in: string;
  check_out: string;
  nights: number;
  room_rate: number;
  nightly_rates?: NightlyRate[] | null;
}

/** Dates of the priced nights: one entry per night, starting on the check-in date. */
export function stayDates(checkIn: string, checkOut: string): string[] {
  if (!checkIn || !checkOut || checkOut <= checkIn) return [];
  return eachDate(checkIn, checkOut).slice(0, nightsBetween(checkIn, checkOut));
}

/**
 * Full per-night price list of a reservation. A stay without custom pricing
 * repeats `room_rate`, so callers can always render every night.
 */
export function nightlyBreakdown(source: NightlyRateSource): NightlyRate[] {
  const dates = stayDates(source.check_in, source.check_out).slice(0, Math.max(1, source.nights));
  const stored = new Map((source.nightly_rates ?? []).map((entry) => [entry.date, Number(entry.rate)]));
  const flat = round2(Number(source.room_rate) || 0);
  return dates.map((date) => ({ date, rate: round2(stored.get(date) ?? flat) }));
}

export function hasVaryingNightlyRates(rates: NightlyRate[]): boolean {
  return new Set(rates.map((entry) => round2(entry.rate))).size > 1;
}

export function sumNightlyRates(rates: NightlyRate[]): number {
  return round2(rates.reduce((total, entry) => total + (Number(entry.rate) || 0), 0));
}

/** Average night price, used as `room_rate` when the nights differ. */
export function averageNightlyRate(rates: NightlyRate[]): number {
  if (rates.length === 0) return 0;
  return round2(sumNightlyRates(rates) / rates.length);
}

/**
 * Drops the list when every night costs the same: the column stays null so a
 * flat-rate stay keeps the single summary line on every printed document.
 */
export function normaliseNightlyRates(rates: NightlyRate[]): NightlyRate[] | null {
  const clean = rates
    .filter((entry) => ISO_DATE.test(entry.date) && Number(entry.rate) > 0)
    .map((entry) => ({ date: entry.date, rate: round2(Number(entry.rate)) }));
  if (clean.length === 0) return null;
  return hasVaryingNightlyRates(clean) ? clean : null;
}

/** Reads the `nightlyRates` payload (form JSON string or stored jsonb array). */
export function parseNightlyRatesPayload(raw: unknown): NightlyRate[] | null {
  let source: unknown = raw;
  if (typeof raw === "string") {
    if (!raw) return null;
    try {
      source = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(source)) return null;

  const rates: NightlyRate[] = [];
  for (const entry of source) {
    if (!entry || typeof entry !== "object") continue;
    const date = (entry as { date?: unknown }).date;
    const rate = Number((entry as { rate?: unknown }).rate);
    if (typeof date !== "string" || !ISO_DATE.test(date)) continue;
    if (!Number.isFinite(rate) || rate <= 0) continue;
    rates.push({ date, rate: round2(rate) });
  }
  return rates.length > 0 ? rates : null;
}

/**
 * Maps a submitted payload onto the stay's own nights. Dates outside the window
 * are ignored and missing nights fall back to `fallbackRate`, so a tampered or
 * stale payload can never move money between nights.
 */
export function alignNightlyRates(
  payload: NightlyRate[] | null,
  stay: { checkIn: string; checkOut: string; nights: number; fallbackRate: number },
): NightlyRate[] {
  const dates = stayDates(stay.checkIn, stay.checkOut).slice(0, Math.max(1, stay.nights));
  const provided = new Map((payload ?? []).map((entry) => [entry.date, round2(entry.rate)]));
  const fallback = round2(stay.fallbackRate);
  return dates.map((date) => ({ date, rate: provided.get(date) ?? fallback }));
}

/** Stable comparison key for a night list (order-insensitive, rate-normalised). */
export function nightlyRatesSignature(rates: NightlyRate[] | null | undefined): string {
  return (rates ?? [])
    .map((entry) => `${entry.date}:${round2(Number(entry.rate) || 0)}`)
    .sort()
    .join("|");
}

export interface NightlyPricing {
  /** Column value: null when every night costs the same. */
  nightly: NightlyRate[] | null;
  /** Stored `room_rate`: the average when the nights differ. */
  roomRate: number;
  /** Gross room total before service charge and PB1. */
  roomGross: number;
  varies: boolean;
}

/**
 * Collapses an aligned night list into the three values a reservation stores.
 * The list is authoritative: when every night carries the same price the sum is
 * still that price × nights, so a night list that only differs from the old
 * `room_rate` never falls back to the stale average.
 */
export function resolveNightlyPricing(
  aligned: NightlyRate[],
  fallbackRate: number,
  nights: number,
): NightlyPricing {
  const varies = nights > 1 && hasVaryingNightlyRates(aligned);
  const priced = aligned.length > 0;
  return {
    nightly: varies ? normaliseNightlyRates(aligned) : null,
    roomRate: priced ? averageNightlyRate(aligned) : round2(fallbackRate),
    roomGross: priced ? sumNightlyRates(aligned) : round2(fallbackRate * nights),
    varies,
  };
}

/**
 * Nights Night Audit already owns: everything before the property business date
 * plus every business date that carries an active room-night folio charge.
 */
export function lockedNightDates(
  dates: string[],
  currentBusinessDate: string | null | undefined,
  postedDates: Iterable<string>,
): string[] {
  const posted = new Set(postedDates);
  const closed = currentBusinessDate || null;
  return dates.filter((date) => posted.has(date) || (closed !== null && date < closed));
}

/** Set form of `lockedNightDates`, for per-row rendering. */
export function lockedNightSet(
  dates: string[],
  currentBusinessDate: string | null | undefined,
  postedDates: Iterable<string>,
): Set<string> {
  return new Set(lockedNightDates(dates, currentBusinessDate, postedDates));
}

/**
 * Restores the stored price of every locked night, so a stale or tampered
 * payload can never re-price a night that is already closed.
 */
export function mergeLockedNightRates(
  aligned: NightlyRate[],
  lockedDates: Iterable<string>,
  storedRate: (date: string) => number,
): NightlyRate[] {
  const locked = new Set(lockedDates);
  return aligned.map((entry) =>
    locked.has(entry.date)
      ? { date: entry.date, rate: round2(Number(storedRate(entry.date)) || 0) }
      : entry,
  );
}
