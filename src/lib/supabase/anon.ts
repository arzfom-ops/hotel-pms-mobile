import { createClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from "./server";

/**
 * Stateless anon client for machine-to-machine routes (channel manager).
 * Tenancy is enforced inside SECURITY DEFINER RPCs that validate the API key.
 */
export function createSupabaseAnonClient() {
  if (!isSupabaseConfigured()) return null;
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function channelManagerSecret(): string {
  return process.env.CM_WEBHOOK_SECRET ?? "";
}
