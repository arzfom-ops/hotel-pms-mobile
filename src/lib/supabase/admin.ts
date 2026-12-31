import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, SUPABASE_URL } from "./env";

const SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

/**
 * Service-role client for the public guest signing route and the v1.12 admin
 * flows (auth user creation / lookup). It bypasses RLS, so it must never be
 * imported into a client component. Returns null when the deployment has not
 * configured the key.
 */
export function createSupabaseAdminClient() {
  if (!isSupabaseConfigured() || !SERVICE_ROLE_KEY) return null;
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function isSignatureStorageConfigured(): boolean {
  return isSupabaseConfigured() && SERVICE_ROLE_KEY.length > 0;
}

/** Shown to the platform owner / hotel Owner when the key is missing. */
export const SERVICE_ROLE_MISSING_MESSAGE =
  "SUPABASE_SERVICE_ROLE_KEY belum diisi di environment server. Tambahkan kunci service role pada .env.local (Project Settings → API → service_role), lalu restart aplikasi.";

export type SupabaseAdmin = SupabaseClient;

/**
 * Same client, but throws a clear Indonesian error instead of returning null so
 * a server action can surface it verbatim to the user.
 */
export function requireSupabaseAdminClient(): SupabaseAdmin {
  if (typeof window !== "undefined") {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY hanya boleh dipakai di server.");
  }
  const client = createSupabaseAdminClient();
  if (!client) throw new Error(SERVICE_ROLE_MISSING_MESSAGE);
  return client;
}

export interface AuthAccount {
  id: string;
  email: string;
  created: boolean;
}

/** Supabase has no "get user by email", so pages of the admin list are scanned. */
export async function findAuthUserByEmail(email: string): Promise<AuthAccount | null> {
  const admin = requireSupabaseAdminClient();
  const needle = email.trim().toLowerCase();
  if (!needle) return null;

  const perPage = 200;
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`Gagal membaca daftar akun: ${error.message}`);

    const users = data?.users ?? [];
    const match = users.find((user) => (user.email ?? "").toLowerCase() === needle);
    if (match) return { id: match.id, email: match.email ?? email, created: false };
    if (users.length < perPage) break;
  }

  return null;
}

/**
 * Reuses the auth account when the email already exists (adding a 2nd branch or
 * a staff member who already works elsewhere) and creates a confirmed account
 * otherwise, so the Owner can sign in immediately without an email round-trip.
 */
export async function ensureAuthAccount({
  email,
  password,
  fullName,
}: {
  email: string;
  password?: string;
  fullName?: string;
}): Promise<AuthAccount> {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await findAuthUserByEmail(normalizedEmail);
  if (existing) return existing;

  if (!password) {
    throw new Error("Password awal wajib diisi (minimal 6 karakter) untuk akun baru.");
  }

  const admin = requireSupabaseAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: normalizedEmail,
    password,
    email_confirm: true,
    user_metadata: fullName ? { full_name: fullName } : undefined,
  });
  if (error || !data?.user) {
    throw new Error(error?.message ?? "Gagal membuat akun login baru.");
  }

  return { id: data.user.id, email: data.user.email ?? normalizedEmail, created: true };
}
