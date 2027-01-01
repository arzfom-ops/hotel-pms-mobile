import type { GuestSegment, MarketSegment, Property } from "./types";

export interface SegmentOption {
  key: GuestSegment;
  label: string;
  short: string;
  hint: string;
}

export const SEGMENT_OPTIONS: SegmentOption[] = [
  {
    key: "WALK_IN",
    label: "Walk-In (Tamu Langsung)",
    short: "Walk-In",
    hint: "Tamu datang langsung ke front desk.",
  },
  {
    key: "INDIVIDUAL",
    label: "Individual (FIT Direct WA/Telp)",
    short: "Individual",
    hint: "FIT yang memesan langsung via WhatsApp / telepon.",
  },
  {
    key: "CORPORATE",
    label: "Corporate (Perusahaan Swasta)",
    short: "Corporate",
    hint: "Rate korporat dengan invoice perusahaan.",
  },
  {
    key: "GOVERNMENT",
    label: "Government (Pemerintah/BUMN)",
    short: "Government",
    hint: "Perjalanan dinas pemerintah, BUMN, atau institusi.",
  },
  {
    key: "OTA",
    label: "OTA (Online Travel Agent)",
    short: "OTA",
    hint: "Booking dari channel online (Traveloka, Agoda, dll).",
  },
  {
    key: "TRAVEL_AGENT",
    label: "Travel Agent (Biro Wisata)",
    short: "Travel Agent",
    hint: "Booking dari biro travel agent.",
  },
  {
    key: "VIP",
    label: "VIP / Complimentary",
    short: "VIP",
    hint: "Tamu VIP, kompliman, atau relasi khusus.",
  },
];

export const ALL_SEGMENTS: GuestSegment[] = SEGMENT_OPTIONS.map((option) => option.key);

/** Segments that may be priced Rp 0 out of the box. */
export const ZERO_RATE_SEGMENTS: GuestSegment[] = ["VIP", "COMPLIMENTARY", "HOUSE_USE"];

// Mirrors market_segments_code_check: the code travels to reservations.segment,
// so it stays an uppercase slug.
const SEGMENT_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,31}$/;

export function isGuestSegment(value: string): value is GuestSegment {
  return SEGMENT_CODE_PATTERN.test(value);
}

function prettifyCode(code: string): string {
  return code
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Default segment master data derived from `properties.active_segments`, used
 * when a property has no market_segments rows yet (Demo Mode, fresh install).
 */
export function fallbackMarketSegments(
  property: Pick<Property, "id" | "active_segments" | "default_segment">,
): MarketSegment[] {
  const active = activeSegmentsOf(property);
  const fallbackDefault = defaultSegmentOf(property);
  return SEGMENT_OPTIONS.map((option, index) => ({
    id: `default-${option.key}`,
    property_id: property.id,
    code: option.key,
    label: option.label,
    hint: option.hint,
    allow_zero_rate: ZERO_RATE_SEGMENTS.includes(option.key),
    is_active: active.includes(option.key),
    is_default: option.key === fallbackDefault,
    sort_order: index + 1,
  }));
}

/** Market segments for a property, falling back to the seven defaults. */
export function resolveMarketSegments(
  property: Property,
  segments?: MarketSegment[] | null,
): MarketSegment[] {
  if (segments && segments.length > 0) {
    return [...segments].sort(
      (a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label, "id"),
    );
  }
  return fallbackMarketSegments(property);
}

/** Active segments a reservation may use, in display order. */
export function activeMarketSegments(
  property: Property,
  segments?: MarketSegment[] | null,
): MarketSegment[] {
  return resolveMarketSegments(property, segments).filter((segment) => segment.is_active);
}

export function segmentOption(
  segment: GuestSegment,
  segments?: MarketSegment[] | null,
): SegmentOption {
  const stored = segments?.find((item) => item.code === segment);
  if (stored) {
    return { key: stored.code, label: stored.label, short: stored.label, hint: stored.hint ?? "" };
  }
  const builtIn = SEGMENT_OPTIONS.find((option) => option.key === segment);
  if (builtIn) return builtIn;
  const label = prettifyCode(segment || "—");
  return { key: segment, label, short: label, hint: "" };
}

export function segmentLabel(segment: GuestSegment, segments?: MarketSegment[] | null): string {
  const option = segmentOption(segment, segments);
  const builtIn = SEGMENT_OPTIONS.some((item) => item.key === segment);
  return builtIn ? option.short : option.label;
}

/** True when the segment is flagged `allow_zero_rate` (complimentary / house use). */
export function allowsZeroRate(segment: GuestSegment, segments?: MarketSegment[] | null): boolean {
  const stored = segments?.find((item) => item.code === segment);
  if (stored) return stored.allow_zero_rate;
  return ZERO_RATE_SEGMENTS.includes(segment);
}

/** Active segments for a property, falling back to all 7 when the column is missing. */
export function activeSegmentsOf(property: Pick<Property, "active_segments">): GuestSegment[] {
  const stored = Array.isArray(property.active_segments)
    ? property.active_segments.filter((segment): segment is GuestSegment => isGuestSegment(segment))
    : [];
  return stored.length > 0 ? stored : ALL_SEGMENTS;
}

export function defaultSegmentOf(
  property: Pick<Property, "active_segments" | "default_segment">,
): GuestSegment {
  const active = activeSegmentsOf(property);
  return isGuestSegment(property.default_segment) && active.includes(property.default_segment)
    ? property.default_segment
    : active[0];
}
