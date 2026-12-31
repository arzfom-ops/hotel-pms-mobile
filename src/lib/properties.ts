import { cache } from "react";
import { isSubscriptionStatus, type SubscriptionStatus } from "./billing";
import { createSupabaseServerClient, isSupabaseConfigured } from "./supabase/server";

/** One row of `public.list_my_properties()` — a branch the viewer may work in. */
export interface MyProperty {
  propertyId: string;
  name: string;
  city: string | null;
  roleName: string;
  subscriptionStatus: SubscriptionStatus;
  isCurrent: boolean;
}

interface ListMyPropertiesRow {
  property_id: string;
  name: string | null;
  city: string | null;
  role_name: string | null;
  subscription_status: string | null;
  is_current: boolean | null;
}

function toMyProperty(row: ListMyPropertiesRow): MyProperty {
  return {
    propertyId: row.property_id,
    name: row.name ?? "Tanpa nama",
    city: row.city,
    roleName: row.role_name ?? "Staff",
    subscriptionStatus: isSubscriptionStatus(row.subscription_status) ? row.subscription_status : "ACTIVE",
    isCurrent: row.is_current === true,
  };
}

/**
 * Cached per request so the layout, the header and the billing gate share one
 * RPC call. A database without migration 0017 returns an empty list instead of
 * breaking the workspace, which keeps v1.0–v1.11 deployments running.
 */
export const getMyProperties = cache(async (): Promise<MyProperty[]> => {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("list_my_properties");
  if (error) return [];

  return ((data ?? []) as ListMyPropertiesRow[]).map(toMyProperty);
});
