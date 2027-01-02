/**
 * Single source of truth for the house rules printed on every guest-facing
 * document. `properties.house_rules` is nullable: null means "the hotel never
 * customised the terms", so the six built-in hospitality defaults below are
 * used and no backfill is needed for existing or newly provisioned properties.
 */
export const DEFAULT_HOUSE_RULES: readonly string[] = [
  "Waktu Check-In pukul 14:00 dan Check-Out pukul 12:00. Early Check-In maupun Late Check-Out mengikuti ketersediaan kamar.",
  "Late Check-Out dikenakan biaya sesuai kebijakan properti (umumnya 50% tarif kamar per malam sampai pukul 18:00 dan 100% setelah pukul 18:00).",
  "Tamu bertanggung jawab atas seluruh tagihan kamar, service charge, PB1, serta fasilitas hotel yang digunakan selama menginap.",
  "Kerusakan atau kehilangan inventaris kamar menjadi tanggung jawab tamu dan dibebankan sesuai nilai penggantian.",
  "Dilarang merokok di dalam kamar dan area tertutup, membawa barang terlarang, serta menambah penghuni kamar tanpa pencatatan resepsionis.",
  "Hotel tidak bertanggung jawab atas kehilangan barang berharga yang tidak dititipkan di front office atau safe deposit box.",
];

/** Drops blank / non-string entries so a half-filled editor never prints empty bullets. */
export function sanitizeHouseRules(rules?: readonly string[] | null): string[] {
  if (!Array.isArray(rules)) return [];
  return rules
    .filter((rule): rule is string => typeof rule === "string")
    .map((rule) => rule.trim())
    .filter((rule) => rule.length > 0);
}

/** Custom rules when the property has any, otherwise the six hospitality defaults. */
export function resolveHouseRules(rules?: readonly string[] | null): string[] {
  const custom = sanitizeHouseRules(rules);
  return custom.length > 0 ? custom : [...DEFAULT_HOUSE_RULES];
}
