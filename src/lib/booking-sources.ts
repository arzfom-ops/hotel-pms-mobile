import type { BookingSource } from "./types";

/** Label shown to users for each source; `OTA` is replaced by the channel name. */
export interface BookingSourceOption {
  key: BookingSource;
  label: string;
  hint: string;
}

export const BOOKING_SOURCES: BookingSourceOption[] = [
  { key: "WALK_IN", label: "Walk-In", hint: "Tamu datang langsung ke front desk." },
  { key: "PHONE_WA", label: "Phone / WA", hint: "Booking lewat telepon atau WhatsApp." },
  { key: "EMAIL", label: "Email", hint: "Permintaan booking lewat email." },
  { key: "WEBSITE", label: "Direct Website", hint: "Booking engine atau form di website hotel." },
  { key: "SOCIAL_MEDIA", label: "Social Media", hint: "Instagram, Facebook, TikTok, atau DM sosial." },
  { key: "SALES", label: "Sales", hint: "Dibawa tim sales ke perusahaan atau instansi." },
  { key: "TRAVEL_AGENT", label: "Travel Agent", hint: "Biro perjalanan / tour leader offline." },
  { key: "OTA", label: "OTA", hint: "Channel online — isi nama OTA-nya." },
];

export const ALL_BOOKING_SOURCES: BookingSource[] = BOOKING_SOURCES.map((option) => option.key);

/** Default for the reservation modal: walk-ins are the most common front-desk entry. */
export const DEFAULT_BOOKING_SOURCE: BookingSource = "WALK_IN";

/** Common channels offered as quick picks for the "Nama OTA" field. */
export const OTA_PRESETS = [
  "Tiket.com",
  "Traveloka",
  "Agoda",
  "Booking.com",
  "Airbnb",
  "Expedia",
  "Trip.com",
  "Pegipegi",
];

const SOURCE_KEYS = new Set<string>(ALL_BOOKING_SOURCES);

export function isBookingSource(value: string | null | undefined): value is BookingSource {
  return typeof value === "string" && SOURCE_KEYS.has(value);
}

export function bookingSourceOption(source: BookingSource): BookingSourceOption {
  return BOOKING_SOURCES.find((option) => option.key === source) ?? BOOKING_SOURCES[0];
}

/**
 * The only function that may turn `reservations.source` into display text, so a
 * raw key such as `PHONE_WA` never reaches a badge, sheet, or report row.
 */
export function formatBookingSource(
  source: BookingSource | string | null | undefined,
  otaName?: string | null,
): string {
  const channel = otaName?.trim();
  if (!source) return channel || BOOKING_SOURCES[0].label;
  if (source === "OTA") return channel || "OTA";
  if (isBookingSource(source)) return bookingSourceOption(source).label;
  // Unknown value from an older build: humanise instead of leaking the key.
  const humanised = source.replaceAll("_", " ").trim();
  return humanised
    ? humanised.replace(/\b\w/g, (character) => character.toUpperCase())
    : BOOKING_SOURCES[0].label;
}
