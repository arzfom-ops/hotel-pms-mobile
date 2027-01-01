import { cache } from "react";
import type { Viewer } from "./auth";
import { createSupabaseServerClient, isSupabaseConfigured } from "./supabase/server";
import { nightAuditModeOf } from "./timezones";

interface EnsureAutoNightAuditResult {
  ran?: boolean;
  closed_days?: number;
  current_business_date?: string;
  reason?: string;
}

/**
 * Auto-catch-up for AUTO properties. The RPC closes every hotel day between the
 * stored business date and the property's local midnight, leaving open cashier
 * shifts and un-checked-in arrivals untouched.
 *
 * The cached viewer object is patched in place so the header, the pages and the
 * Finance screen of this same request render the synced business date. A
 * database without migration 0021 returns an RPC error, which is ignored: the
 * app must keep working for MANUAL properties exactly as before.
 */
export const ensureAutoNightAudit = cache(async (viewer: Viewer): Promise<void> => {
  if (viewer.isDemo || !isSupabaseConfigured()) return;
  if (nightAuditModeOf(viewer.property.night_audit_mode) !== "AUTO") return;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("ensure_auto_night_audit");
  if (error) return;

  const result = (data ?? {}) as EnsureAutoNightAuditResult;
  const nextBusinessDate = result.current_business_date;
  if (typeof nextBusinessDate === "string" && nextBusinessDate) {
    viewer.property.current_business_date = nextBusinessDate;
  }
});
