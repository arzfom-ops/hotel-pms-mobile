"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { readText, type ActionState } from "./_context";

const SESSION_EXPIRED = "Sesi berakhir. Silakan login ulang.";
const DEMO_PROFILE_NOTICE = "Perubahan profil tidak tersedia di Mode Demo.";
const DEMO_PASSWORD_NOTICE = "Ubah password tidak tersedia di Mode Demo.";

const MIN_PASSWORD_LENGTH = 6;

/** Passwords are compared byte for byte, so they are never trimmed. */
function readSecret(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

/**
 * Renames the signed-in account. The RPC keeps `staff` and every
 * `property_memberships` row in sync, the Auth metadata keeps the next session
 * consistent, and `revalidatePath` refreshes the header avatar initials.
 */
export async function updateMyProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!isSupabaseConfigured()) return { ok: false, message: DEMO_PROFILE_NOTICE };

  const viewer = await getViewer();
  if (!viewer) return { ok: false, message: SESSION_EXPIRED };
  if (viewer.isDemo) return { ok: false, message: DEMO_PROFILE_NOTICE };

  const fullName = readText(formData, "fullName");
  if (!fullName) return { ok: false, message: "Nama lengkap wajib diisi." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("update_my_profile", { p_full_name: fullName });
  if (error) {
    return {
      ok: false,
      message: error.message.includes("FULL_NAME_REQUIRED")
        ? "Nama lengkap wajib diisi."
        : error.message,
    };
  }

  const { error: metadataError } = await supabase.auth.updateUser({ data: { full_name: fullName } });
  if (metadataError) return { ok: false, message: metadataError.message };

  revalidatePath("/", "layout");
  return { ok: true, message: "Nama lengkap berhasil diperbarui." };
}

/**
 * Changes the password of the signed-in account. Re-authenticating with the
 * current password first means a borrowed session alone cannot take the account
 * over; only then is the new password written to Supabase Auth.
 */
export async function changeMyPassword(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!isSupabaseConfigured()) return { ok: false, message: DEMO_PASSWORD_NOTICE };

  const viewer = await getViewer();
  if (!viewer) return { ok: false, message: SESSION_EXPIRED };
  if (viewer.isDemo) return { ok: false, message: DEMO_PASSWORD_NOTICE };

  const currentPassword = readSecret(formData, "currentPassword");
  const newPassword = readSecret(formData, "newPassword");
  const confirmPassword = readSecret(formData, "confirmPassword");

  if (!currentPassword) return { ok: false, message: "Password saat ini wajib diisi." };
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, message: `Password baru minimal ${MIN_PASSWORD_LENGTH} karakter.` };
  }
  if (newPassword !== confirmPassword) {
    return { ok: false, message: "Konfirmasi password baru tidak sama." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const email = user?.email?.trim() ?? "";
  if (!email) return { ok: false, message: SESSION_EXPIRED };

  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email,
    password: currentPassword,
  });
  if (verifyError) return { ok: false, message: "Password saat ini tidak sesuai." };

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { ok: false, message: error.message };

  return { ok: true, message: "Password berhasil diperbarui." };
}
