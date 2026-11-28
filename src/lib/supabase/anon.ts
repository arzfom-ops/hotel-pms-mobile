import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { isSupabaseConfigured } from "./server";

/**
 * Stateless anon client for machine-to-machine routes (channel manager).
 * Tenancy is enforced inside SECURITY DEFINER RPCs that resolve the property
 * from the API key in `properties.cm_api_key`.
 */
export function createSupabaseAnonClient() {
  if (!isSupabaseConfigured()) return null;
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
