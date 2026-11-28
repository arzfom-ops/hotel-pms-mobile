"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { readText, type ActionState } from "./_context";

const NOT_CONFIGURED =
  "Supabase is not configured. Copy .env.example to .env.local and fill in your project keys.";

async function bootstrap(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  propertyName: string,
  fullName: string,
  email: string,
) {
  const { error } = await supabase.rpc("bootstrap_property", {
    p_name: propertyName,
    p_full_name: fullName,
    p_email: email,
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
      await bootstrap(
        supabase,
        String(meta.property_name ?? "My Hotel"),
        String(meta.full_name ?? email.split("@")[0]),
        email,
      );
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
  const email = readText(formData, "email");
  const password = readText(formData, "password");

  if (!fullName || !propertyName || !email || !password) {
    return { ok: false, message: "All fields are required." };
  }
  if (password.length < 8) {
    return { ok: false, message: "Use a password with at least 8 characters." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, property_name: propertyName },
    },
  });

  if (error) return { ok: false, message: error.message };

  if (!data.session) {
    return {
      ok: true,
      message:
        "Account created. Confirm your email, then sign in — your property and roles will be created automatically.",
    };
  }

  try {
    await bootstrap(supabase, propertyName, fullName, email);
  } catch (bootstrapError) {
    return {
      ok: false,
      message:
        bootstrapError instanceof Error
          ? `Account created, but property setup failed: ${bootstrapError.message}. Sign in again to retry.`
          : "Account created, but property setup failed.",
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
    await bootstrap(supabase, propertyName, viewer.staff.full_name, viewer.staff.email);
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
