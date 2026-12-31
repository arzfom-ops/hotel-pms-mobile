"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { BILLING_CYCLE_DAYS, isSubscriptionPlan, isSubscriptionStatus } from "@/lib/billing";
import { getAdminProperties, getPlatformAdmin, propertyDueAt } from "@/lib/platform-admin";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { readNumber, readText, type ActionState } from "./_context";

const NOT_CONFIGURED =
  "Supabase belum dikonfigurasi. Salin .env.example ke .env.local dan isi kunci proyek Anda.";

const DENIED = "Akses ditolak — khusus Pemilik Sistem.";
const EXPIRED_SESSION = "Sesi admin berakhir. Silakan login ulang.";

function addDaysIso(from: Date, days: number): string {
  const next = new Date(from.getTime() + days * 86_400_000);
  return next.toISOString();
}

function parseEndsAt(value: string): string | null | "INVALID" {
  if (!value) return null;
  const parsed = Date.parse(`${value.slice(0, 10)}T23:59:59Z`);
  return Number.isNaN(parsed) ? "INVALID" : new Date(parsed).toISOString();
}

export async function adminSignIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!isSupabaseConfigured()) return { ok: false, message: NOT_CONFIGURED };

  const email = readText(formData, "email");
  const password = readText(formData, "password");
  if (!email || !password) {
    return { ok: false, message: "Email dan password wajib diisi." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return { ok: false, message: error?.message ?? "Email atau password salah." };
  }

  const { data: isAdmin, error: adminError } = await supabase.rpc("is_platform_admin");
  if (adminError || isAdmin !== true) {
    await supabase.auth.signOut();
    return { ok: false, message: DENIED };
  }

  revalidatePath("/", "layout");
  redirect("/admin");
}

export async function adminSignOut(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  revalidatePath("/", "layout");
  redirect("/admin/login");
}

async function currentProperty(propertyId: string) {
  const properties = await getAdminProperties();
  return properties.find((property) => property.id === propertyId) ?? null;
}

export async function adminUpdateSubscription(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!isSupabaseConfigured()) return { ok: false, message: NOT_CONFIGURED };
  const admin = await getPlatformAdmin();
  if (!admin) return { ok: false, message: EXPIRED_SESSION };

  const propertyId = readText(formData, "propertyId");
  const plan = readText(formData, "plan").toUpperCase();
  const status = readText(formData, "status").toUpperCase();
  const extraRooms = Math.round(readNumber(formData, "extraRooms", 0));
  const endsAt = parseEndsAt(readText(formData, "endsAt"));

  if (!propertyId) return { ok: false, message: "Hotel tidak ditemukan." };
  if (!isSubscriptionPlan(plan)) return { ok: false, message: "Paket langganan tidak dikenal." };
  if (!isSubscriptionStatus(status)) return { ok: false, message: "Status langganan tidak dikenal." };
  if (!Number.isFinite(extraRooms) || extraRooms < 0 || extraRooms > 500) {
    return { ok: false, message: "Jumlah kamar tambahan harus antara 0 dan 500." };
  }
  if (endsAt === "INVALID") return { ok: false, message: "Tanggal jatuh tempo tidak valid." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_update_property_subscription", {
    p_property_id: propertyId,
    p_plan: plan,
    p_extra_rooms: extraRooms,
    p_status: status,
    p_ends_at: endsAt,
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin");
  return { ok: true, message: "Langganan hotel diperbarui." };
}

/** 1-click renewal: ACTIVE and +30 days from the later of now / current expiry. */
export async function adminExtendSubscription(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!isSupabaseConfigured()) return { ok: false, message: NOT_CONFIGURED };
  const admin = await getPlatformAdmin();
  if (!admin) return { ok: false, message: EXPIRED_SESSION };

  const propertyId = readText(formData, "propertyId");
  if (!propertyId) return { ok: false, message: "Hotel tidak ditemukan." };

  const property = await currentProperty(propertyId);
  if (!property) return { ok: false, message: "Hotel tidak ditemukan." };

  const due = propertyDueAt(property);
  const dueAt = due ? Date.parse(due) : Number.NaN;
  const base = Number.isNaN(dueAt) || dueAt < Date.now() ? new Date() : new Date(dueAt);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_update_property_subscription", {
    p_property_id: property.id,
    p_plan: property.subscription_plan,
    p_extra_rooms: property.extra_rooms,
    p_status: "ACTIVE",
    p_ends_at: addDaysIso(base, BILLING_CYCLE_DAYS),
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin");
  return { ok: true, message: `${property.name} diperpanjang ${BILLING_CYCLE_DAYS} hari.` };
}

/** 1-click suspend / reactivate. Reactivating keeps the plan and restarts the cycle. */
export async function adminToggleSuspension(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!isSupabaseConfigured()) return { ok: false, message: NOT_CONFIGURED };
  const admin = await getPlatformAdmin();
  if (!admin) return { ok: false, message: EXPIRED_SESSION };

  const propertyId = readText(formData, "propertyId");
  if (!propertyId) return { ok: false, message: "Hotel tidak ditemukan." };

  const property = await currentProperty(propertyId);
  if (!property) return { ok: false, message: "Hotel tidak ditemukan." };

  const suspending = property.subscription_status !== "SUSPENDED";
  const due = property.subscription_ends_at;
  const dueAt = due ? Date.parse(due) : Number.NaN;
  const endsAt = suspending
    ? property.subscription_ends_at
    : Number.isNaN(dueAt) || dueAt < Date.now()
      ? addDaysIso(new Date(), BILLING_CYCLE_DAYS)
      : property.subscription_ends_at;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_update_property_subscription", {
    p_property_id: property.id,
    p_plan: property.subscription_plan,
    p_extra_rooms: property.extra_rooms,
    p_status: suspending ? "SUSPENDED" : "ACTIVE",
    p_ends_at: endsAt,
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin");
  return {
    ok: true,
    message: suspending
      ? `${property.name} ditangguhkan sementara.`
      : `${property.name} diaktifkan kembali.`,
  };
}
