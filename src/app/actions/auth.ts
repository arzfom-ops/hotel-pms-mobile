"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { recommendPlanForRooms } from "@/lib/billing";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import {
  DEFAULT_NIGHT_AUDIT_MODE,
  DEFAULT_TIMEZONE,
  isIndonesianTimezone,
  isNightAuditMode,
} from "@/lib/timezones";
import { readNumber, readText, type ActionState } from "./_context";

const NOT_CONFIGURED =
  "Supabase is not configured. Copy .env.example to .env.local and fill in your project keys.";

interface BootstrapInput {
  propertyName: string;
  fullName: string;
  email: string;
  city?: string;
  plan?: string;
  extraRooms?: number;
  timezone?: string;
  nightAuditMode?: string;
}

async function bootstrap(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  input: BootstrapInput,
) {
  const { error } = await supabase.rpc("bootstrap_property", {
    p_name: input.propertyName,
    p_full_name: input.fullName,
    p_email: input.email,
    p_city: input.city ?? null,
    p_plan: input.plan ?? "STARTER",
    p_extra_rooms: input.extraRooms ?? 0,
    p_timezone: input.timezone ?? DEFAULT_TIMEZONE,
    p_night_audit_mode: input.nightAuditMode ?? DEFAULT_NIGHT_AUDIT_MODE,
  });
  if (error) throw new Error(error.message);
}

export async function signIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!isSupabaseConfigured()) return { ok: false, message: NOT_CONFIGURED };

  const email = readText(formData, "email");
  const password = readText(formData, "password");
  const next = readText(formData, "next") || "/dashboard";

  if (!email || !password) {
    return { ok: false, message: "Email and password are required." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return { ok: false, message: error?.message ?? "Unable to sign in with those credentials." };
  }

  const { data: staffRow } = await supabase
    .from("staff")
    .select("id")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!staffRow) {
    const meta = data.user.user_metadata ?? {};
    try {
      await bootstrap(supabase, {
        propertyName: String(meta.property_name ?? "My Hotel"),
        fullName: String(meta.full_name ?? email.split("@")[0]),
        email,
        city: meta.property_city ? String(meta.property_city) : undefined,
        plan: meta.plan ? String(meta.plan) : undefined,
        extraRooms: Number(meta.extra_rooms ?? 0) || 0,
        timezone: meta.timezone ? String(meta.timezone) : undefined,
        nightAuditMode: meta.night_audit_mode ? String(meta.night_audit_mode) : undefined,
      });
    } catch (bootstrapError) {
      return {
        ok: false,
        message:
          bootstrapError instanceof Error
            ? `Signed in, but property setup failed: ${bootstrapError.message}`
            : "Signed in, but property setup failed.",
      };
    }
  }

  revalidatePath("/", "layout");
  redirect(next.startsWith("/") ? next : "/dashboard");
}

export async function signUp(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!isSupabaseConfigured()) return { ok: false, message: NOT_CONFIGURED };

  const fullName = readText(formData, "fullName");
  const propertyName = readText(formData, "propertyName");
  const city = readText(formData, "city");
  const email = readText(formData, "email");
  const password = readText(formData, "password");
  const roomCount = Math.round(readNumber(formData, "roomCount", 10));
  const timezone = readText(formData, "timezone") || DEFAULT_TIMEZONE;
  const nightAuditMode = (readText(formData, "nightAuditMode") || DEFAULT_NIGHT_AUDIT_MODE).toUpperCase();

  if (!fullName || !propertyName || !email || !password) {
    return { ok: false, message: "Nama hotel, kota, nama owner, email dan password wajib diisi." };
  }
  if (!city) return { ok: false, message: "Kota hotel wajib diisi." };
  if (password.length < 8) {
    return { ok: false, message: "Gunakan password minimal 8 karakter." };
  }
  if (!Number.isFinite(roomCount) || roomCount < 1 || roomCount > 500) {
    return { ok: false, message: "Jumlah kamar harus antara 1 dan 500." };
  }
  if (!isIndonesianTimezone(timezone)) {
    return { ok: false, message: "Zona waktu harus WIB, WITA, atau WIT." };
  }
  if (!isNightAuditMode(nightAuditMode)) {
    return { ok: false, message: "Mode Night Audit harus Manual atau Otomatis." };
  }

  // Recomputed on the server so the stored plan and add-on always match the
  // room count; the live preview in the form is only a hint.
  const quote = recommendPlanForRooms(roomCount);

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        property_name: propertyName,
        property_city: city,
        room_count: roomCount,
        plan: quote.plan,
        extra_rooms: quote.extraRooms,
        timezone,
        night_audit_mode: nightAuditMode,
      },
    },
  });

  if (error) return { ok: false, message: error.message };

  if (!data.session) {
    return {
      ok: true,
      message:
        "Akun berhasil dibuat. Konfirmasi email Anda lalu masuk — properti, peran dan trial 14 hari dibuat otomatis.",
    };
  }

  try {
    await bootstrap(supabase, {
      propertyName,
      fullName,
      email,
      city,
      plan: quote.plan,
      extraRooms: quote.extraRooms,
      timezone,
      nightAuditMode,
    });
  } catch (bootstrapError) {
    return {
      ok: false,
      message:
        bootstrapError instanceof Error
          ? `Akun dibuat, tetapi setup properti gagal: ${bootstrapError.message}. Masuk lagi untuk mencoba ulang.`
          : "Akun dibuat, tetapi setup properti gagal.",
    };
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function createProperty(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!isSupabaseConfigured()) return { ok: false, message: NOT_CONFIGURED };

  const viewer = await getViewer();
  if (!viewer) return { ok: false, message: "Sign in first." };

  const propertyName = readText(formData, "propertyName");
  if (!propertyName) return { ok: false, message: "Property name is required." };

  const supabase = await createSupabaseServerClient();
  try {
    await bootstrap(supabase, {
      propertyName,
      fullName: viewer.staff.full_name,
      email: viewer.staff.email,
    });
  } catch (bootstrapError) {
    return {
      ok: false,
      message: bootstrapError instanceof Error ? bootstrapError.message : "Property setup failed.",
    };
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function signOut(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  revalidatePath("/", "layout");
  redirect("/login");
}
