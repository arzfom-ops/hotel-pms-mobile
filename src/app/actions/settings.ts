"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { subscriptionOf } from "@/lib/billing";
import { normalisePermissions } from "@/lib/permissions";
import { isGuestSegment } from "@/lib/segments";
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

  const { error } = await supabase
    .from("properties")
    .update({
      name,
      legal_name: readText(formData, "legalName") || null,
      phone: readText(formData, "phone") || null,
      email: readText(formData, "email") || null,
      address: readText(formData, "address") || null,
    })
    .eq("id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: "Profil properti disimpan." };
}

export async function updateSegments(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("settings.manage");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const active = [
    ...new Set(readList(formData, "activeSegments").filter((segment) => isGuestSegment(segment))),
  ];
  if (active.length === 0) {
    return { ok: false, message: "Pilih minimal satu segmen pasar yang aktif." };
  }

  const defaultInput = readText(formData, "defaultSegment");
  const defaultSegment =
    isGuestSegment(defaultInput) && active.includes(defaultInput) ? defaultInput : active[0];

  const { error } = await supabase
    .from("properties")
    .update({ active_segments: active, default_segment: defaultSegment })
    .eq("id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: "Segmen pasar properti diperbarui." };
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
  if (error) return { ok: false, message: error.message };

  revalidateSettings();
  return { ok: true, message: `Room ${roomNumber} added.` };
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

  let account: AuthAccount;
  try {
    account = await ensureAuthAccount({ email, password, fullName });
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Gagal menyiapkan akun login staf.",
    };
  }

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
