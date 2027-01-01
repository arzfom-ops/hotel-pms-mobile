import type { IndonesianTimezone, NightAuditMode } from "./types";

interface TimezoneOption {
  value: IndonesianTimezone;
  label: string;
  shortLabel: string;
}

/** The three Indonesian zones, ordered west to east (WIB → WITA → WIT). */
export const TIMEZONE_OPTIONS: readonly TimezoneOption[] = [
  {
    value: "Asia/Jakarta",
    label: "WIB — Waktu Indonesia Barat (Asia/Jakarta)",
    shortLabel: "WIB",
  },
  {
    value: "Asia/Makassar",
    label: "WITA — Waktu Indonesia Tengah (Asia/Makassar)",
    shortLabel: "WITA",
  },
  {
    value: "Asia/Jayapura",
    label: "WIT — Waktu Indonesia Timur (Asia/Jayapura)",
    shortLabel: "WIT",
  },
];

export const DEFAULT_TIMEZONE: IndonesianTimezone = "Asia/Jakarta";

export function isIndonesianTimezone(value: string): value is IndonesianTimezone {
  return TIMEZONE_OPTIONS.some((option) => option.value === value);
}

/** WIB / WITA / WIT for the three supported zones, the raw id otherwise. */
export function timezoneShortLabel(timezone: string | null | undefined): string {
  const match = TIMEZONE_OPTIONS.find((option) => option.value === timezone);
  return match ? match.shortLabel : (timezone ?? DEFAULT_TIMEZONE);
}

interface NightAuditModeOption {
  value: NightAuditMode;
  label: string;
  hint: string;
}

export const NIGHT_AUDIT_MODE_OPTIONS: readonly NightAuditModeOption[] = [
  {
    value: "MANUAL",
    label: "Manual",
    hint: "Staf menjalankan tutup buku secara manual dari Finance → Night Audit.",
  },
  {
    value: "AUTO",
    label: "Otomatis (00:00 Lokal)",
    hint: "Tanggal buku otomatis maju setelah jam 00:00 sesuai zona waktu hotel. Shift kasir yang masih terbuka dan tamu yang belum check-in tetap dibiarkan untuk staf pagi.",
  },
];

export const DEFAULT_NIGHT_AUDIT_MODE: NightAuditMode = "MANUAL";

export function isNightAuditMode(value: string): value is NightAuditMode {
  return value === "MANUAL" || value === "AUTO";
}

/** Normalises a database value that predates migration 0021 (or a RPC default). */
export function nightAuditModeOf(value: string | null | undefined): NightAuditMode {
  return value === "AUTO" ? "AUTO" : "MANUAL";
}

/** Compact badge text: "Night Audit: Otomatis (WIB)" or "Night Audit: Manual". */
export function nightAuditModeLabel(
  mode: NightAuditMode | null | undefined,
  timezone: string | null | undefined,
): string {
  return nightAuditModeOf(mode) === "AUTO"
    ? `Otomatis (${timezoneShortLabel(timezone)})`
    : "Manual";
}
