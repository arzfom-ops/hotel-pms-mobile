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

/** A role of one manageable branch — the options of the per-branch role picker. */
export interface BranchRole {
  id: string;
  name: string;
  isSystemOwner: boolean;
}

/** One row of `public.list_manageable_properties()` — a branch the Owner may staff. */
export interface ManageableProperty {
  propertyId: string;
  name: string;
  city: string | null;
  isCurrent: boolean;
  roles: BranchRole[];
}

interface ListManageablePropertiesRow {
  property_id: string;
  name: string | null;
  city: string | null;
  is_current: boolean | null;
  roles: { id?: string; name?: string; is_system_owner?: boolean }[] | null;
}

function toManageableProperty(row: ListManageablePropertiesRow): ManageableProperty {
  const roles = Array.isArray(row.roles) ? row.roles : [];
  return {
    propertyId: row.property_id,
    name: row.name ?? "Tanpa nama",
    city: row.city,
    isCurrent: row.is_current === true,
    roles: roles
      .filter((role): role is { id: string; name?: string; is_system_owner?: boolean } =>
        typeof role?.id === "string",
      )
      .map((role) => ({
        id: role.id,
        name: role.name ?? "Tanpa nama",
        isSystemOwner: role.is_system_owner === true,
      })),
  };
}

/**
 * Branches where the viewer holds `settings.manage`, each with its roles. The
 * Staff modal only shows the "Assign Cabang" section when this returns 2+ rows,
 * and a database without migration 0018 returns an empty list.
 */
export const getManageableProperties = cache(async (): Promise<ManageableProperty[]> => {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("list_manageable_properties");
  if (error) return [];

  return ((data ?? []) as ListManageablePropertiesRow[]).map(toManageableProperty);
});
