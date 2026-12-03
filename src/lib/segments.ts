import type { GuestSegment, Property } from "./types";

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
    hint: "Booking dari biro perjalanan / tour agent.",
  },
  {
    key: "VIP",
    label: "VIP / Complimentary",
    short: "VIP",
    hint: "Tamu VIP, kompliman, atau relasi khusus.",
  },
];

export const ALL_SEGMENTS: GuestSegment[] = SEGMENT_OPTIONS.map((option) => option.key);

const SEGMENT_KEYS = new Set<string>(ALL_SEGMENTS);

export function isGuestSegment(value: string): value is GuestSegment {
  return SEGMENT_KEYS.has(value);
}

export function segmentOption(segment: GuestSegment): SegmentOption {
  return SEGMENT_OPTIONS.find((option) => option.key === segment) ?? SEGMENT_OPTIONS[0];
}

export function segmentLabel(segment: GuestSegment): string {
  return segmentOption(segment).short;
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
