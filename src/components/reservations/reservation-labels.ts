import { formatIDR } from "@/lib/format";
import type { RateAction, ReservationChangeAction } from "@/lib/types";

export const RATE_ACTION_LABEL: Record<RateAction, string> = {
  KEEP_OLD: "Pertahankan Tarif Lama",
  USE_NEW: "Gunakan Tarif Kamar Baru",
  CUSTOM: "Tarif Custom (Override)",
};

export const RATE_ACTION_HINT: Record<RateAction, string> = {
  KEEP_OLD: "Free upgrade / kompensasi — tamu tetap membayar tarif kamar lama.",
  USE_NEW: "Paid upgrade / downgrade — memakai base rate kategori kamar baru.",
  CUSTOM: "Override manual — isi tarif per malam yang disepakati.",
};

export const OLD_ROOM_STATUS_OPTIONS: { key: string; label: string; hint: string }[] = [
  { key: "DIRTY", label: "Vacant Dirty", hint: "Default — kamar menunggu housekeeping." },
  { key: "OUT_OF_ORDER", label: "Out of Order (OOO)", hint: "AC / plumbing bermasalah, kamar diblok." },
  { key: "CLEAN", label: "Vacant Clean", hint: "Tamu pindah tanpa memakai kamar lama." },
];

export const CHANGE_ACTION_LABEL: Record<ReservationChangeAction, string> = {
  EDIT_RESERVATION: "Edit Reservasi",
  RATE_OVERRIDE: "Override Tarif",
  ROOM_MOVE: "Pindah Kamar",
  GUEST_UPDATE: "Update Tamu",
};

export const CHANGE_ACTION_TONE: Record<
  ReservationChangeAction,
  "indigo" | "amber" | "violet" | "blue"
> = {
  EDIT_RESERVATION: "indigo",
  RATE_OVERRIDE: "amber",
  ROOM_MOVE: "violet",
  GUEST_UPDATE: "blue",
};

export const CHANGE_FIELD_LABEL: Record<string, string> = {
  check_in: "Check-in",
  check_out: "Check-out",
  nights: "Malam",
  room: "Kamar",
  room_type: "Kategori",
  room_rate: "Tarif / malam",
  room_total: "Subtotal kamar",
  service_charge: "Service charge",
  pb1: "PB1",
  total_amount: "Total",
  meal_plan: "Meal plan",
  breakfast_pax: "Breakfast pax",
  breakfast_allocation: "Alokasi sarapan",
  segment: "Segmen",
  ota_name: "Nama OTA",
  guarantee_type: "Jaminan",
  adults: "Dewasa",
  children: "Anak",
  notes: "Catatan",
  "guest.full_name": "Nama tamu",
  "guest.phone": "Telepon tamu",
  "guest.id_number": "KTP / Passport",
  "guest.nationality": "Kewarganegaraan",
  "guest.title": "Sapaan",
};

const MONEY_FIELDS = new Set([
  "room_rate",
  "room_total",
  "service_charge",
  "pb1",
  "total_amount",
  "breakfast_allocation",
]);

export function changeValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (MONEY_FIELDS.has(field)) return formatIDR(Number(value));
  return String(value).replaceAll("_", " ");
}

export function oldRoomStatusLabel(status?: string): string {
  return OLD_ROOM_STATUS_OPTIONS.find((option) => option.key === status)?.label ?? status ?? "—";
}
