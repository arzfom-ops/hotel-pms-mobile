import { createClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, SUPABASE_URL } from "./env";

const SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

/**
 * Service-role client for the public guest signing route. It bypasses RLS, so
 * it must never be imported into a client component. Returns null when the
 * deployment has not configured the key.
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
