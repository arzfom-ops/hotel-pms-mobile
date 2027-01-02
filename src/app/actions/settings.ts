"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { subscriptionOf } from "@/lib/billing";
import { normalisePermissions } from "@/lib/permissions";
import { sanitizeHouseRules } from "@/lib/house-rules";
import { isGuestSegment } from "@/lib/segments";
import { isIndonesianTimezone, isNightAuditMode } from "@/lib/timezones";
import { ensureAuthAccount, type AuthAccount } from "@/lib/supabase/admin";
import type { AddonCategory, AddonTaxBehavior, GuestSegment, TaxMode } from "@/lib/types";
import {
  actionContext,
  readList,
  readNumber,
  readText,
  type ActionState,
  type Supabase,
} from "./_context";

const SETTINGS_PATHS = ["/settings", "/dashboard", "/rooms", "/finance", "/reports"];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function revalidateSettings() {
  for (const path of SETTINGS_PATHS) revalidatePath(path);
}

export async function updateTaxConfig(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const pb1Rate = readNumber(formData, "pb1Rate", 10);
  const serviceChargeRate = readNumber(formData, "serviceChargeRate", 0);
  const serviceChargeEnabled = readText(formData, "serviceChargeEnabled") === "on";
  const taxMode: TaxMode = readText(formData, "taxMode") === "INCLUSIVE" ? "INCLUSIVE" : "EXCLUSIVE";

  if (pb1Rate < 0 || pb1Rate > 100) return { ok: false, message: "PB1 rate must be between 0 and 100." };
  if (serviceChargeRate < 0 || serviceChargeRate > 100) {
    return { ok: false, message: "Service charge must be between 0 and 100." };
  }

  const { error } = await supabase
    .from("properties")
    .update({
      pb1_rate: pb1Rate,
      service_charge_enabled: serviceChargeEnabled,
      service_charge_rate: serviceChargeRate,
      tax_mode: taxMode,
    })
    .eq("id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: "Property tax configuration saved." };
}

export async function updatePropertyProfile(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const name = readText(formData, "propertyName");
  if (!name) return { ok: false, message: "Nama properti wajib diisi." };

  const timezone = readText(formData, "timezone");
  const nightAuditMode = readText(formData, "nightAuditMode").toUpperCase();
  if (timezone && !isIndonesianTimezone(timezone)) {
    return { ok: false, message: "Zona waktu harus WIB, WITA, atau WIT." };
  }
  if (nightAuditMode && !isNightAuditMode(nightAuditMode)) {
    return { ok: false, message: "Mode Night Audit harus Manual atau Otomatis." };
  }

  // Only touch the v1.13.1 columns when the Owner actually changed them, so a
  // database that has not applied migration 0021 still saves the plain profile.
  const schedule =
    timezone && timezone !== viewer.property.timezone ? { timezone } : {};
  const auditMode =
    nightAuditMode && nightAuditMode !== viewer.property.night_audit_mode
      ? { night_audit_mode: nightAuditMode }
      : {};

  const { error } = await supabase
    .from("properties")
    .update({
      name,
      legal_name: readText(formData, "legalName") || null,
      phone: readText(formData, "phone") || null,
      email: readText(formData, "email") || null,
      address: readText(formData, "address") || null,
      ...schedule,
      ...auditMode,
    })
    .eq("id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: "Profil properti disimpan." };
}

const HOUSE_RULES_MAX_COUNT = 20;
const HOUSE_RULES_MAX_LENGTH = 500;

function houseRulesErrorMessage(message: string): string {
  if (message.includes("house_rules")) {
    return "Migrasi 0024_custom_house_rules.sql belum dijalankan pada database ini.";
  }
  return message;
}

/**
 * Ketentuan Menginap (House Rules) live on the property row, so every guest
 * document (registration card, signature modal, QR page, confirmation PDF)
 * reads the same resolved list. A property that never saved rules keeps
 * `house_rules = null` and therefore the six built-in defaults.
 */
export async function updateHouseRules(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const rules = sanitizeHouseRules(readList(formData, "rule"));
  if (rules.length === 0) {
    return { ok: false, message: "Minimal satu ketentuan menginap wajib diisi." };
  }
  if (rules.length > HOUSE_RULES_MAX_COUNT) {
    return { ok: false, message: `Maksimal ${HOUSE_RULES_MAX_COUNT} ketentuan menginap.` };
  }
  if (rules.some((rule) => rule.length > HOUSE_RULES_MAX_LENGTH)) {
    return { ok: false, message: `Setiap ketentuan maksimal ${HOUSE_RULES_MAX_LENGTH} karakter.` };
  }

  const { error } = await supabase
    .from("properties")
    .update({
      house_rules: rules,
      show_house_rules_on_confirmation: readText(formData, "showOnConfirmation") === "on",
    })
    .eq("id", viewer.property.id);
  if (error) return { ok: false, message: houseRulesErrorMessage(error.message) };

  revalidateSettings();
  return { ok: true, message: "Ketentuan menginap disimpan." };
}

function segmentCodeFrom(input: string, fallbackLabel: string): string {
  const raw = input.trim() || fallbackLabel;
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

/**
 * properties.active_segments stays the v1.13 source of truth for the modal, so
 * every market_segments mutation mirrors the active codes and the default back
 * onto the property row.
 */
async function syncPropertySegments(supabase: Supabase, propertyId: string): Promise<void> {
  const { data } = await supabase
    .from("market_segments")
    .select("code, is_active, is_default, sort_order")
    .eq("property_id", propertyId)
    .order("sort_order");

  const rows = (data ?? []) as { code: string; is_active: boolean; is_default: boolean }[];
  const active = rows.filter((row) => row.is_active).map((row) => row.code);
  const defaultSegment =
    rows.find((row) => row.is_default && row.is_active)?.code ?? active[0] ?? "WALK_IN";

  await supabase
    .from("properties")
    .update({
      active_segments: active.length > 0 ? active : ["WALK_IN"],
      default_segment: defaultSegment,
    })
    .eq("id", propertyId);
}

function segmentWriteError(message: string, code: string): string {
  if (message.includes("market_segments_property_code_idx") || message.includes("duplicate key")) {
    return `Kode segmen ${code} sudah dipakai. Gunakan kode lain atau edit segmen yang sudah ada.`;
  }
  return message;
}

export async function createMarketSegment(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const label = readText(formData, "label");
  const hint = readText(formData, "hint");
  const code = segmentCodeFrom(readText(formData, "code"), label);
  const allowZeroRate = readText(formData, "allowZeroRate") === "on";
  const isActive = readText(formData, "isActive") !== "off";

  if (!label) return { ok: false, message: "Nama segmen wajib diisi." };
  if (!isGuestSegment(code)) {
    return { ok: false, message: "Kode segmen 2–32 karakter: huruf, angka, atau garis bawah." };
  }

  const { data: last } = await supabase
    .from("market_segments")
    .select("sort_order")
    .eq("property_id", viewer.property.id)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await supabase.from("market_segments").insert({
    property_id: viewer.property.id,
    code,
    label,
    hint: hint || null,
    allow_zero_rate: allowZeroRate,
    is_active: isActive,
    is_default: false,
    sort_order: Number(last?.sort_order ?? 0) + 1,
  });
  if (error) return { ok: false, message: segmentWriteError(error.message, code) };

  await syncPropertySegments(supabase, viewer.property.id);
  revalidateSettings();
  return { ok: true, message: `Segmen ${label} dibuat.` };
}

export async function updateMarketSegment(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const segmentId = readText(formData, "segmentId");
  if (!segmentId) return { ok: false, message: "Segmen tidak ditemukan." };

  const { data: current } = await supabase
    .from("market_segments")
    .select("id, code, label, hint, allow_zero_rate, is_active, is_default")
    .eq("id", segmentId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!current) return { ok: false, message: "Segmen tidak ditemukan." };

  // The form may only flip one of the two switches; every other field keeps its
  // stored value when it is not present in the payload.
  const hasLabel = formData.has("label");
  const label = hasLabel ? readText(formData, "label") : (current.label as string);
  if (!label) return { ok: false, message: "Nama segmen wajib diisi." };

  const hint = formData.has("hint") ? readText(formData, "hint") : (current.hint as string | null);
  const allowZeroRate = formData.has("allowZeroRate")
    ? readText(formData, "allowZeroRate") === "on"
    : Boolean(current.allow_zero_rate);
  const isActive = formData.has("isActive")
    ? readText(formData, "isActive") === "on"
    : Boolean(current.is_active);
  const makeDefault = readText(formData, "makeDefault") === "on";

  if (!isActive && !makeDefault) {
    const { count } = await supabase
      .from("market_segments")
      .select("id", { count: "exact", head: true })
      .eq("property_id", viewer.property.id)
      .eq("is_active", true)
      .neq("id", segmentId);
    if (!count) {
      return { ok: false, message: "Minimal satu segmen harus aktif." };
    }
  }

  const { error } = await supabase
    .from("market_segments")
    .update({
      label,
      hint: hint || null,
      allow_zero_rate: allowZeroRate,
      is_active: isActive || makeDefault,
    })
    .eq("id", segmentId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  if (makeDefault) {
    await supabase
      .from("market_segments")
      .update({ is_default: false })
      .eq("property_id", viewer.property.id)
      .neq("id", segmentId);
    await supabase
      .from("market_segments")
      .update({ is_default: true, is_active: true })
      .eq("id", segmentId)
      .eq("property_id", viewer.property.id);
  } else if (current.is_default && !isActive) {
    await supabase
      .from("market_segments")
      .update({ is_default: false })
      .eq("id", segmentId)
      .eq("property_id", viewer.property.id);
  }

  await syncPropertySegments(supabase, viewer.property.id);
  revalidateSettings();
  return { ok: true, message: `Segmen ${label} diperbarui.` };
}

export async function deleteMarketSegment(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const segmentId = readText(formData, "segmentId");
  if (!segmentId) return { ok: false, message: "Segmen tidak ditemukan." };

  const { data: segment } = await supabase
    .from("market_segments")
    .select("id, code, label, is_default")
    .eq("id", segmentId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!segment) return { ok: false, message: "Segmen tidak ditemukan." };

  // Historical reports read reservations.segment, so a segment in use stays.
  const { count } = await supabase
    .from("reservations")
    .select("id", { count: "exact", head: true })
    .eq("property_id", viewer.property.id)
    .eq("segment", segment.code);
  if (count && count > 0) {
    return {
      ok: false,
      message: `SEGMENT_IN_USE: ${segment.label} masih dipakai ${count} reservasi. Nonaktifkan segmen ini agar tidak muncul di modal reservasi.`,
    };
  }

  const { error } = await supabase
    .from("market_segments")
    .delete()
    .eq("id", segmentId)
    .eq("property_id", viewer.property.id);
  if (error) {
    if (error.message.includes("SEGMENT_IN_USE")) {
      return {
        ok: false,
        message: `SEGMENT_IN_USE: ${segment.label} masih dipakai reservasi lama dan tidak dapat dihapus.`,
      };
    }
    return { ok: false, message: error.message };
  }

  if (segment.is_default) {
    const { data: next } = await supabase
      .from("market_segments")
      .select("id")
      .eq("property_id", viewer.property.id)
      .eq("is_active", true)
      .order("sort_order")
      .limit(1)
      .maybeSingle();
    if (next?.id) {
      await supabase
        .from("market_segments")
        .update({ is_default: true })
        .eq("id", next.id)
        .eq("property_id", viewer.property.id);
    }
  }

  await syncPropertySegments(supabase, viewer.property.id);
  revalidateSettings();
  return { ok: true, message: `Segmen ${segment.label} dihapus.` };
}

export async function createRoomType(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const name = readText(formData, "name");
  const code = readText(formData, "code").toUpperCase();
  const capacity = Math.max(1, Math.round(readNumber(formData, "capacity", 2)));
  const baseRate = Math.max(0, readNumber(formData, "baseRate", 0));

  if (!name || !code) return { ok: false, message: "Room type name and code are required." };

  const { error } = await supabase.from("room_types").insert({
    property_id: viewer.property.id,
    name,
    code,
    capacity,
    base_rate: baseRate,
  });
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: `Room type ${name} created.` };
}

export async function createRoom(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const roomNumber = readText(formData, "roomNumber");
  const floor = Math.round(readNumber(formData, "floor", 1));
  const roomTypeId = readText(formData, "roomTypeId");
  if (!roomNumber || !roomTypeId) return { ok: false, message: "Room number and room type are required." };

  const { count } = await supabase
    .from("rooms")
    .select("id", { count: "exact", head: true })
    .eq("property_id", viewer.property.id);
  const quota = subscriptionOf(viewer.property).maxRooms;
  if ((count ?? 0) >= quota) {
    return {
      ok: false,
      message:
        "Kuota kamar paket Anda sudah penuh. Hubungi admin untuk tambah kamar (+Rp 15.000/kamar) atau upgrade paket.",
    };
  }

  const { error } = await supabase.from("rooms").insert({
    property_id: viewer.property.id,
    room_number: roomNumber,
    floor,
    room_type_id: roomTypeId,
    status: "CLEAN",
  });
  if (error) {
    return {
      ok: false,
      message: error.message.includes("duplicate")
        ? "Nomor kamar sudah digunakan di properti ini."
        : error.message,
    };
  }

  revalidateSettings();
  return { ok: true, message: `Room ${roomNumber} added.` };
}

const DUPLICATE_ROOM_NUMBER_MESSAGE = "Nomor kamar sudah digunakan di properti ini.";
const ROOM_EDIT_FORBIDDEN_MESSAGE =
  "Peran Anda tidak diizinkan mengubah data kamar. Minta Owner memberikan izin “Manage property & master data”.";
const ROOM_HAS_HISTORY_MESSAGE =
  "Kamar sudah memiliki riwayat transaksi dan tidak dapat dihapus permanen. Ubah nomor/tipe atau set Out of Order jika sedang renovasi.";

export async function updateRoom(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const roomId = readText(formData, "roomId");
  if (!roomId) return { ok: false, message: "Kamar tidak ditemukan." };

  const roomNumber = readText(formData, "roomNumber");
  const floor = Math.max(1, Math.round(readNumber(formData, "floor", 1)));
  const roomTypeId = readText(formData, "roomTypeId");

  if (!roomNumber) return { ok: false, message: "Nomor kamar wajib diisi." };
  if (!roomTypeId) return { ok: false, message: "Kategori kamar wajib dipilih." };

  const { data: room } = await supabase
    .from("rooms")
    .select("id")
    .eq("id", roomId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!room) return { ok: false, message: "Kamar tidak ditemukan pada properti ini." };

  const { data: duplicate } = await supabase
    .from("rooms")
    .select("id")
    .eq("property_id", viewer.property.id)
    .eq("room_number", roomNumber)
    .neq("id", roomId)
    .maybeSingle();
  if (duplicate) return { ok: false, message: DUPLICATE_ROOM_NUMBER_MESSAGE };

  const { data: roomType } = await supabase
    .from("room_types")
    .select("id")
    .eq("id", roomTypeId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!roomType) return { ok: false, message: "Kategori kamar tidak ditemukan di properti ini." };

  const { data: updated, error } = await supabase
    .from("rooms")
    .update({
      room_number: roomNumber,
      floor,
      room_type_id: roomTypeId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", roomId)
    .eq("property_id", viewer.property.id)
    .select("id");
  if (error) {
    return {
      ok: false,
      message: error.message.includes("duplicate") ? DUPLICATE_ROOM_NUMBER_MESSAGE : error.message,
    };
  }
  if (!updated || updated.length === 0) {
    return { ok: false, message: ROOM_EDIT_FORBIDDEN_MESSAGE };
  }

  revalidateSettings();
  return { ok: true, message: `Kamar ${roomNumber} diperbarui.` };
}

/**
 * Permanently removes a room that was never used. Any reservation — active or
 * historical — blocks the delete so folio, shift, and report history stay
 * readable; a renovation is an Out of Order status, not a delete.
 */
export async function deleteRoom(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const roomId = readText(formData, "roomId");
  if (!roomId) return { ok: false, message: "Kamar tidak ditemukan." };

  const { data: room } = await supabase
    .from("rooms")
    .select("id, room_number")
    .eq("id", roomId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!room) return { ok: false, message: "Kamar tidak ditemukan pada properti ini." };

  const { data: reservations } = await supabase
    .from("reservations")
    .select("status")
    .eq("property_id", viewer.property.id)
    .eq("room_id", roomId);

  const statuses = ((reservations ?? []) as { status: string }[]).map((row) => row.status);
  if (statuses.some((status) => status === "CONFIRMED" || status === "IN_HOUSE")) {
    return { ok: false, message: "Kamar tidak dapat dihapus karena masih memiliki reservasi aktif." };
  }
  if (statuses.length > 0) return { ok: false, message: ROOM_HAS_HISTORY_MESSAGE };

  // A reservation that moved on keeps a room_moves row pointing at this room,
  // so the move log alone also counts as transaction history.
  const { count: moveCount } = await supabase
    .from("room_moves")
    .select("id", { count: "exact", head: true })
    .eq("property_id", viewer.property.id)
    .or(`from_room_id.eq.${roomId},to_room_id.eq.${roomId}`);
  if ((moveCount ?? 0) > 0) return { ok: false, message: ROOM_HAS_HISTORY_MESSAGE };

  const { error: logError } = await supabase
    .from("housekeeping_logs")
    .delete()
    .eq("property_id", viewer.property.id)
    .eq("room_id", roomId);
  if (logError) return { ok: false, message: logError.message };

  const { data: deleted, error } = await supabase
    .from("rooms")
    .delete()
    .eq("id", roomId)
    .eq("property_id", viewer.property.id)
    .select("id");
  if (error) {
    return {
      ok: false,
      message: error.message.includes("foreign key") ? ROOM_HAS_HISTORY_MESSAGE : error.message,
    };
  }
  if (!deleted || deleted.length === 0) {
    return { ok: false, message: ROOM_EDIT_FORBIDDEN_MESSAGE };
  }

  revalidateSettings();
  return {
    ok: true,
    message: `Kamar ${room.room_number} dihapus permanen. Kuota kamar bertambah 1.`,
  };
}

type RatePlanInput = {
  code: string;
  name: string;
  modifierType: "PERCENT" | "AMOUNT";
  modifierValue: number;
  roomTypeId: string | null;
  defaultSegment: GuestSegment | null;
};

function readRatePlanForm(formData: FormData): RatePlanInput {
  const defaultSegmentInput = readText(formData, "defaultSegment");
  return {
    code: readText(formData, "code").toUpperCase(),
    name: readText(formData, "name"),
    modifierType: readText(formData, "modifierType") === "AMOUNT" ? "AMOUNT" : "PERCENT",
    modifierValue: readNumber(formData, "modifierValue", 0),
    roomTypeId: readText(formData, "roomTypeId") || null,
    defaultSegment: isGuestSegment(defaultSegmentInput) ? defaultSegmentInput : null,
  };
}

function validateRatePlan(input: RatePlanInput): string | null {
  if (!input.code) return "Kode rate plan wajib diisi (contoh: BAR, CORP, PROMO).";
  if (!/^[A-Z0-9]{2,10}$/.test(input.code)) {
    return "Kode rate plan 2–10 karakter (huruf/angka).";
  }
  if (!input.name) return "Nama rate plan wajib diisi.";
  if (!Number.isFinite(input.modifierValue)) return "Nilai modifier harus berupa angka.";
  if (input.modifierType === "PERCENT" && Math.abs(input.modifierValue) > 100) {
    return "Modifier persen tidak boleh melebihi 100%.";
  }
  return null;
}

function ratePlanErrorMessage(message: string, code: string): string {
  return message.includes("duplicate")
    ? `Kode rate plan ${code} sudah dipakai. Gunakan kode lain atau edit rate plan yang sudah ada.`
    : message;
}

export async function createRatePlan(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const input = readRatePlanForm(formData);
  const invalid = validateRatePlan(input);
  if (invalid) return { ok: false, message: invalid };

  const { error } = await supabase.from("rate_plans").insert({
    property_id: viewer.property.id,
    name: input.name,
    code: input.code,
    modifier_type: input.modifierType,
    modifier_value: input.modifierValue,
    room_type_id: input.roomTypeId,
    default_segment: input.defaultSegment,
    is_active: true,
  });
  if (error) return { ok: false, message: ratePlanErrorMessage(error.message, input.code) };

  revalidateSettings();
  return { ok: true, message: `Rate plan ${input.name} dibuat.` };
}

export async function updateRatePlan(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const ratePlanId = readText(formData, "ratePlanId");
  if (!ratePlanId) return { ok: false, message: "Rate plan tidak ditemukan." };

  const input = readRatePlanForm(formData);
  const invalid = validateRatePlan(input);
  if (invalid) return { ok: false, message: invalid };

  const { error } = await supabase
    .from("rate_plans")
    .update({
      name: input.name,
      code: input.code,
      modifier_type: input.modifierType,
      modifier_value: input.modifierValue,
      room_type_id: input.roomTypeId,
      default_segment: input.defaultSegment,
    })
    .eq("id", ratePlanId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: ratePlanErrorMessage(error.message, input.code) };

  revalidateSettings();
  return { ok: true, message: `Rate plan ${input.name} diperbarui.` };
}

export async function toggleRatePlan(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const ratePlanId = readText(formData, "ratePlanId");
  const active = readText(formData, "active") === "1";
  if (!ratePlanId) return { ok: false, message: "Rate plan tidak ditemukan." };

  const { data: plan } = await supabase
    .from("rate_plans")
    .select("id, code")
    .eq("id", ratePlanId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!plan) return { ok: false, message: "Rate plan tidak ditemukan." };

  const { error } = await supabase
    .from("rate_plans")
    .update({ is_active: active })
    .eq("id", ratePlanId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: `${plan.code} ${active ? "diaktifkan" : "dinonaktifkan"}.` };
}

function readMealPlanForm(formData: FormData) {
  return {
    code: readText(formData, "code").toUpperCase(),
    name: readText(formData, "name"),
    includesBreakfast: readText(formData, "includesBreakfast") === "on",
    breakfastRatePerPax: Math.max(0, readNumber(formData, "breakfastRatePerPax", 0)),
  };
}

function validateMealPlan(input: ReturnType<typeof readMealPlanForm>): string | null {
  if (!input.code) return "Kode paket (mis. RO / RB) wajib diisi.";
  if (!/^[A-Z0-9]{2,8}$/.test(input.code)) return "Kode paket 2–8 karakter (huruf/angka).";
  if (!input.name) return "Nama paket wajib diisi.";
  if (input.includesBreakfast && input.breakfastRatePerPax <= 0) {
    return "Alokasi breakfast harus lebih dari 0 saat paket termasuk sarapan.";
  }
  return null;
}

export async function createMealPlan(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const input = readMealPlanForm(formData);
  const invalid = validateMealPlan(input);
  if (invalid) return { ok: false, message: invalid };

  const { error } = await supabase.from("meal_plans").insert({
    property_id: viewer.property.id,
    code: input.code,
    name: input.name,
    includes_breakfast: input.includesBreakfast,
    breakfast_rate_per_pax: input.includesBreakfast ? input.breakfastRatePerPax : 0,
    is_default: false,
    is_active: true,
  });
  if (error) {
    return {
      ok: false,
      message: error.message.includes("duplicate")
        ? `Kode paket ${input.code} sudah dipakai.`
        : error.message,
    };
  }

  revalidateSettings();
  return { ok: true, message: `Meal plan ${input.name} dibuat.` };
}

export async function updateMealPlan(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const mealPlanId = readText(formData, "mealPlanId");
  if (!mealPlanId) return { ok: false, message: "Meal plan tidak ditemukan." };

  const input = readMealPlanForm(formData);
  const invalid = validateMealPlan(input);
  if (invalid) return { ok: false, message: invalid };

  const { error } = await supabase
    .from("meal_plans")
    .update({
      code: input.code,
      name: input.name,
      includes_breakfast: input.includesBreakfast,
      breakfast_rate_per_pax: input.includesBreakfast ? input.breakfastRatePerPax : 0,
    })
    .eq("id", mealPlanId)
    .eq("property_id", viewer.property.id);
  if (error) {
    return {
      ok: false,
      message: error.message.includes("duplicate")
        ? `Kode paket ${input.code} sudah dipakai.`
        : error.message,
    };
  }

  revalidateSettings();
  return { ok: true, message: `Meal plan ${input.name} diperbarui.` };
}

export async function toggleMealPlan(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const mealPlanId = readText(formData, "mealPlanId");
  const active = readText(formData, "active") === "1";
  if (!mealPlanId) return { ok: false, message: "Meal plan tidak ditemukan." };

  const { data: plan } = await supabase
    .from("meal_plans")
    .select("id, code, is_default")
    .eq("id", mealPlanId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!plan) return { ok: false, message: "Meal plan tidak ditemukan." };
  if (!active && plan.is_default) {
    return { ok: false, message: "Jadikan paket lain sebagai default sebelum menonaktifkan paket default." };
  }

  const { error } = await supabase
    .from("meal_plans")
    .update({ is_active: active })
    .eq("id", mealPlanId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: `${plan.code} ${active ? "diaktifkan" : "dinonaktifkan"}.` };
}

export async function setDefaultMealPlan(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const mealPlanId = readText(formData, "mealPlanId");
  if (!mealPlanId) return { ok: false, message: "Meal plan tidak ditemukan." };

  const { data: plan } = await supabase
    .from("meal_plans")
    .select("id, code")
    .eq("id", mealPlanId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!plan) return { ok: false, message: "Meal plan tidak ditemukan." };

  const { error: clearError } = await supabase
    .from("meal_plans")
    .update({ is_default: false })
    .eq("property_id", viewer.property.id)
    .neq("id", mealPlanId);
  if (clearError) return { ok: false, message: clearError.message };

  const { error } = await supabase
    .from("meal_plans")
    .update({ is_default: true, is_active: true })
    .eq("id", mealPlanId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: `${plan.code} menjadi meal plan default.` };
}

export async function createRole(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const name = readText(formData, "name");
  const description = readText(formData, "description");
  const permissions = normalisePermissions(readList(formData, "permissions"));

  if (!name) return { ok: false, message: "Role name is required." };
  if (permissions.length === 0) return { ok: false, message: "Pick at least one permission for the role." };

  const { error } = await supabase.from("roles").insert({
    property_id: viewer.property.id,
    name,
    description: description || null,
    permissions,
    is_system_owner: false,
  });
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: `Role ${name} created.` };
}

export async function updateRole(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const roleId = readText(formData, "roleId");
  const name = readText(formData, "name");
  const description = readText(formData, "description");
  const permissions = normalisePermissions(readList(formData, "permissions"));

  const { data: role } = await supabase
    .from("roles")
    .select("*")
    .eq("id", roleId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!role) return { ok: false, message: "Role not found." };
  if (role.is_system_owner) {
    return { ok: false, message: "The Owner system role is locked to prevent lock-out." };
  }
  if (!name) return { ok: false, message: "Role name is required." };
  if (permissions.length === 0) return { ok: false, message: "Pick at least one permission for the role." };

  const { error } = await supabase
    .from("roles")
    .update({ name, description: description || null, permissions })
    .eq("id", roleId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: `Role ${name} updated.` };
}

export async function deleteRole(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const roleId = readText(formData, "roleId");
  const { data: role } = await supabase
    .from("roles")
    .select("*")
    .eq("id", roleId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!role) return { ok: false, message: "Role not found." };
  if (role.is_system_owner) {
    return { ok: false, message: "The Owner system role cannot be deleted." };
  }
  if (role.id === viewer.role.id) {
    return { ok: false, message: "You cannot delete the role assigned to your own account." };
  }

  const { count } = await supabase
    .from("staff")
    .select("id", { count: "exact", head: true })
    .eq("role_id", roleId);
  if ((count ?? 0) > 0) {
    return { ok: false, message: `Reassign the ${count} staff member(s) on this role before deleting it.` };
  }

  const { error } = await supabase
    .from("roles")
    .delete()
    .eq("id", roleId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: `Role ${role.name} deleted.` };
}

const ADDON_CATEGORIES: AddonCategory[] = ["EXTRA_BED", "FNB", "LAUNDRY", "OTHER"];
const ADDON_TAX_BEHAVIORS: AddonTaxBehavior[] = ["NETT", "FOLLOW_PROPERTY"];

function readAddonForm(formData: FormData) {
  const categoryInput = readText(formData, "category") as AddonCategory;
  const taxBehaviorInput = readText(formData, "taxBehavior") as AddonTaxBehavior;
  return {
    name: readText(formData, "name"),
    category: ADDON_CATEGORIES.includes(categoryInput) ? categoryInput : "OTHER",
    unitPrice: Math.max(0, readNumber(formData, "unitPrice", 0)),
    taxBehavior: ADDON_TAX_BEHAVIORS.includes(taxBehaviorInput) ? taxBehaviorInput : "NETT",
  };
}

function addonErrorMessage(message: string): string {
  return message.includes("duplicate")
    ? "Nama item sudah ada di katalog properti ini."
    : message;
}

export async function createAddonItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const input = readAddonForm(formData);
  if (!input.name) return { ok: false, message: "Nama item wajib diisi." };

  const { error } = await supabase.from("addon_items").insert({
    property_id: viewer.property.id,
    name: input.name,
    category: input.category,
    unit_price: input.unitPrice,
    tax_behavior: input.taxBehavior,
    is_active: true,
  });
  if (error) return { ok: false, message: addonErrorMessage(error.message) };

  revalidateSettings();
  return { ok: true, message: `${input.name} ditambahkan ke katalog add-on.` };
}

export async function updateAddonItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const addonItemId = readText(formData, "addonItemId");
  if (!addonItemId) return { ok: false, message: "Item add-on tidak ditemukan." };

  const input = readAddonForm(formData);
  if (!input.name) return { ok: false, message: "Nama item wajib diisi." };

  const { error } = await supabase
    .from("addon_items")
    .update({
      name: input.name,
      category: input.category,
      unit_price: input.unitPrice,
      tax_behavior: input.taxBehavior,
    })
    .eq("id", addonItemId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: addonErrorMessage(error.message) };

  revalidateSettings();
  return { ok: true, message: `${input.name} diperbarui.` };
}

export async function toggleAddonItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const addonItemId = readText(formData, "addonItemId");
  const active = readText(formData, "active") === "1";
  if (!addonItemId) return { ok: false, message: "Item add-on tidak ditemukan." };

  const { error } = await supabase
    .from("addon_items")
    .update({ is_active: active })
    .eq("id", addonItemId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: `Item ${active ? "diaktifkan" : "dinonaktifkan"}.` };
}

export async function deleteAddonItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const addonItemId = readText(formData, "addonItemId");
  if (!addonItemId) return { ok: false, message: "Item add-on tidak ditemukan." };

  const { error } = await supabase
    .from("addon_items")
    .delete()
    .eq("id", addonItemId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: "Item add-on dihapus dari katalog." };
}

export async function regenerateCmApiKey(): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const cmApiKey = randomBytes(24).toString("hex");
  const { error } = await supabase
    .from("properties")
    .update({ cm_api_key: cmApiKey })
    .eq("id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return {
    ok: true,
    message: "Channel manager API key regenerated. Update every connected channel manager with the new key.",
  };
}

/* ------------------------------------------------------------------ team ---- */

function membershipErrorMessage(message: string): string {
  if (message.includes("CANNOT_DEACTIVATE_SELF")) {
    return "Anda tidak dapat menonaktifkan akun Anda sendiri.";
  }
  if (message.includes("CANNOT_DEMOTE_SELF")) {
    return "Anda tidak dapat mengubah peran akun Owner sendiri.";
  }
  if (message.includes("FORBIDDEN")) {
    return "Hanya Owner atau peran dengan izin “Manage property & master data” yang dapat mengubah tim.";
  }
  if (message.includes("ROLE_NOT_FOUND")) return "Peran tidak ditemukan pada properti ini.";
  if (message.includes("USER_NOT_FOUND")) return "Akun login staf tidak ditemukan.";
  if (message.includes("NO_ACTIVE_PROPERTY")) return "Tidak ada properti aktif. Pilih properti terlebih dahulu.";
  if (
    message.includes("owner_upsert_branch_membership") ||
    message.includes("list_manageable_properties") ||
    message.includes("has_property_permission")
  ) {
    return "Migrasi 0018_multi_branch_staff_assign.sql belum dijalankan pada database ini.";
  }
  if (message.includes("does not exist")) {
    return "Migrasi 0017_multi_property_and_staff_management.sql belum dijalankan pada database ini.";
  }
  return message;
}

interface MembershipInput {
  userId: string;
  roleId: string;
  fullName: string;
  email: string;
  isActive: boolean;
}

async function upsertMembership(
  supabase: Supabase,
  input: MembershipInput,
): Promise<{ roleName: string | null; error: string | null }> {
  const { data, error } = await supabase.rpc("owner_upsert_membership", {
    p_user_id: input.userId,
    p_role_id: input.roleId,
    p_full_name: input.fullName,
    p_email: input.email,
    p_is_active: input.isActive,
  });
  if (error) return { roleName: null, error: membershipErrorMessage(error.message) };
  return { roleName: (data as { role_name?: string } | null)?.role_name ?? null, error: null };
}

interface BranchAssignment {
  propertyId: string;
  roleId: string;
}

/**
 * Reads the "Assign Cabang" checkboxes. The active branch is always included
 * with the primary role, so a form without the branch section (Owner of a
 * single hotel) submits exactly the v1.12 payload.
 */
function readBranchAssignments(
  formData: FormData,
  currentPropertyId: string,
  primaryRoleId: string,
): BranchAssignment[] {
  const assignments = new Map<string, string>([[currentPropertyId, primaryRoleId]]);
  for (const propertyId of readList(formData, "branchIds")) {
    const roleId = readText(formData, `branchRole_${propertyId}`);
    if (!roleId) continue;
    assignments.set(propertyId, roleId);
  }
  return [...assignments].map(([propertyId, roleId]) => ({ propertyId, roleId }));
}

async function upsertBranchMembership(
  supabase: Supabase,
  input: MembershipInput & { propertyId: string },
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc("owner_upsert_branch_membership", {
    p_property_id: input.propertyId,
    p_user_id: input.userId,
    p_role_id: input.roleId,
    p_full_name: input.fullName,
    p_email: input.email,
    p_is_active: input.isActive,
  });
  return { error: error ? membershipErrorMessage(error.message) : null };
}

/** "+ Tambah Staf" — creates (or reuses) the login and links it to this property. */
export async function createStaffMember(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const fullName = readText(formData, "fullName");
  const email = readText(formData, "email").toLowerCase();
  const password = readText(formData, "password");
  const roleId = readText(formData, "roleId");

  if (!fullName) return { ok: false, message: "Nama lengkap wajib diisi." };
  if (!EMAIL_PATTERN.test(email)) return { ok: false, message: "Email tidak valid." };
  if (password && password.length < 6) return { ok: false, message: "Password awal minimal 6 karakter." };
  if (!roleId) return { ok: false, message: "Pilih peran untuk staf ini." };

  const { data: role } = await supabase
    .from("roles")
    .select("id, name")
    .eq("id", roleId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!role) return { ok: false, message: "Peran tidak ditemukan pada properti ini." };

  const assignments = readBranchAssignments(formData, viewer.property.id, roleId);

  let account: AuthAccount;
  try {
    account = await ensureAuthAccount({ email, password, fullName });
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Gagal menyiapkan akun login staf.",
    };
  }

  if (assignments.length === 1) {
    const result = await upsertMembership(supabase, {
      userId: account.id,
      roleId,
      fullName,
      email,
      isActive: true,
    });
    if (result.error) return { ok: false, message: result.error };

    revalidateSettings();
    return {
      ok: true,
      message: account.created
        ? `${fullName} ditambahkan sebagai ${role.name}. Login ${email}${password ? ` / password: ${password}` : ""}.`
        : `${fullName} ditambahkan sebagai ${role.name}. Email ${email} sudah punya akun, password lama tetap berlaku.`,
    };
  }

  let assigned = 0;
  for (const assignment of assignments) {
    const result = await upsertBranchMembership(supabase, {
      propertyId: assignment.propertyId,
      userId: account.id,
      roleId: assignment.roleId,
      fullName,
      email,
      isActive: true,
    });
    if (result.error) {
      return {
        ok: false,
        message: `${result.error}${assigned > 0 ? ` ${assigned} cabang sudah tersimpan.` : ""}`,
      };
    }
    assigned += 1;
  }

  revalidateSettings();
  return {
    ok: true,
    message: `Staf berhasil ditambahkan ke ${assigned} cabang. Login ${email}${password ? ` / password: ${password}` : ""}.`,
  };
}

async function loadMembership(supabase: Supabase, userId: string, propertyId: string) {
  const { data } = await supabase
    .from("property_memberships")
    .select("user_id, role_id, full_name, email, is_active")
    .eq("property_id", propertyId)
    .eq("user_id", userId)
    .maybeSingle();
  return data as
    | { user_id: string; role_id: string; full_name: string; email: string; is_active: boolean }
    | null;
}

/** Ubah Role — same membership, new role from this property's role list. */
export async function updateStaffRole(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const userId = readText(formData, "userId");
  const roleId = readText(formData, "roleId");
  if (!userId || !roleId) return { ok: false, message: "Staf dan peran wajib dipilih." };

  const membership = await loadMembership(supabase, userId, viewer.property.id);
  if (!membership) return { ok: false, message: "Staf tidak ditemukan pada properti ini." };

  const result = await upsertMembership(supabase, {
    userId,
    roleId,
    fullName: membership.full_name,
    email: membership.email,
    isActive: membership.is_active,
  });
  if (result.error) return { ok: false, message: result.error };

  revalidateSettings();
  return { ok: true, message: `Peran ${membership.full_name} diubah menjadi ${result.roleName ?? "peran baru"}.` };
}

/** Nonaktifkan / Aktifkan a staff membership for this property only. */
export async function setStaffActive(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const userId = readText(formData, "userId");
  const active = readText(formData, "active") === "1";
  if (!userId) return { ok: false, message: "Staf tidak ditemukan." };

  const membership = await loadMembership(supabase, userId, viewer.property.id);
  if (!membership) return { ok: false, message: "Staf tidak ditemukan pada properti ini." };

  const result = await upsertMembership(supabase, {
    userId,
    roleId: membership.role_id,
    fullName: membership.full_name,
    email: membership.email,
    isActive: active,
  });
  if (result.error) return { ok: false, message: result.error };

  revalidateSettings();
  return {
    ok: true,
    message: active
      ? `${membership.full_name} diaktifkan kembali di properti ini.`
      : `${membership.full_name} dinonaktifkan. Akses ke properti ini dicabut, data tetap tersimpan.`,
  };
}

/**
 * "Edit Staf" for a multi-branch Owner: changes the role in the active branch
 * and assigns the same login to every additionally ticked branch. Unticking a
 * branch never removes access — deactivation stays an explicit per-branch
 * action so a mis-click cannot revoke a colleague's login.
 */
export async function saveStaffBranches(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const userId = readText(formData, "userId");
  if (!userId) return { ok: false, message: "Staf tidak ditemukan." };

  const membership = await loadMembership(supabase, userId, viewer.property.id);
  if (!membership) return { ok: false, message: "Staf tidak ditemukan pada properti ini." };

  const fullName = readText(formData, "fullName") || membership.full_name;
  const currentRoleId = readText(formData, `branchRole_${viewer.property.id}`) || membership.role_id;
  const assignments = readBranchAssignments(formData, viewer.property.id, currentRoleId);
  const extraBranches = assignments.filter((item) => item.propertyId !== viewer.property.id);

  const current = await upsertMembership(supabase, {
    userId,
    roleId: currentRoleId,
    fullName,
    email: membership.email,
    isActive: membership.is_active,
  });
  if (current.error) return { ok: false, message: current.error };

  if (extraBranches.length === 0) {
    revalidateSettings();
    return {
      ok: true,
      message: `Peran ${fullName} diubah menjadi ${current.roleName ?? "peran baru"}.`,
    };
  }

  let assigned = 1;
  for (const branch of extraBranches) {
    const result = await upsertBranchMembership(supabase, {
      propertyId: branch.propertyId,
      userId,
      roleId: branch.roleId,
      fullName,
      email: membership.email,
      isActive: true,
    });
    if (result.error) {
      return { ok: false, message: `${result.error} ${assigned} cabang sudah tersimpan.` };
    }
    assigned += 1;
  }

  revalidateSettings();
  return { ok: true, message: `${fullName} kini terdaftar di ${assigned} cabang.` };
}
