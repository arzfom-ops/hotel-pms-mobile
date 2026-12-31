import { cache } from "react";
import { redirect } from "next/navigation";
import {
  daysUntil,
  isSubscriptionPlan,
  isSubscriptionStatus,
  monthlyPriceFor,
  planDefinition,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from "./billing";
import { createSupabaseServerClient, isSupabaseConfigured } from "./supabase/server";
import type { PlatformProperty } from "./types";

export interface PlatformAdmin {
  userId: string;
  email: string | null;
  fullName: string | null;
}

interface AdminPropertyRow {
  id: string;
  name: string | null;
  city: string | null;
  subscription_plan: string | null;
  extra_rooms: number | null;
  subscription_status: string | null;
  trial_ends_at: string | null;
  subscription_ends_at: string | null;
  active_rooms: number | null;
  monthly_reservations: number | null;
  current_business_date: string | null;
}

function toPlatformProperty(row: AdminPropertyRow): PlatformProperty {
  return {
    id: row.id,
    name: row.name ?? "Tanpa nama",
    city: row.city,
    subscription_plan: isSubscriptionPlan(row.subscription_plan)
      ? (row.subscription_plan as SubscriptionPlan)
      : planDefinition(row.subscription_plan).key,
    extra_rooms: Number(row.extra_rooms ?? 0) || 0,
    subscription_status: isSubscriptionStatus(row.subscription_status)
      ? (row.subscription_status as SubscriptionStatus)
      : "ACTIVE",
    trial_ends_at: row.trial_ends_at,
    subscription_ends_at: row.subscription_ends_at,
    activeRooms: Number(row.active_rooms ?? 0) || 0,
    monthlyReservations: Number(row.monthly_reservations ?? 0) || 0,
    currentBusinessDate: row.current_business_date,
  };
}

/** Cached per request so the admin layout, page and actions share one check. */
export const getPlatformAdmin = cache(async (): Promise<PlatformAdmin | null> => {
  if (!isSupabaseConfigured()) return null;

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase.rpc("is_platform_admin");
  if (error || data !== true) return null;

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  return {
    userId: user.id,
    email: user.email ?? null,
    fullName: typeof meta.full_name === "string" ? meta.full_name : null,
  };
});

export async function requirePlatformAdmin(): Promise<PlatformAdmin> {
  const admin = await getPlatformAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}

export interface AdminKpi {
  totalProperties: number;
  activeProperties: number;
  trialProperties: number;
  suspendedProperties: number;
  totalRooms: number;
  mrr: number;
  dueSoon: number;
}

export interface AdminOverview {
  properties: PlatformProperty[];
  kpi: AdminKpi;
}

/** End of the cycle that currently bills this hotel. */
export function propertyDueAt(property: PlatformProperty): string | null {
  return property.subscription_status === "TRIAL" ? property.trial_ends_at : property.subscription_ends_at;
}

export async function getAdminProperties(): Promise<PlatformProperty[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_list_properties");
  if (error) throw new Error(error.message);
  return ((data ?? []) as AdminPropertyRow[]).map(toPlatformProperty);
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const properties = await getAdminProperties();
  const now = new Date();

  const kpi: AdminKpi = {
    totalProperties: properties.length,
    activeProperties: 0,
    trialProperties: 0,
    suspendedProperties: 0,
    totalRooms: 0,
    mrr: 0,
    dueSoon: 0,
  };

  for (const property of properties) {
    kpi.totalRooms += property.activeRooms;
    if (property.subscription_status === "ACTIVE") {
      kpi.activeProperties += 1;
      // Only paying partners count towards MRR; trials are still free.
      kpi.mrr += monthlyPriceFor(property.subscription_plan, property.extra_rooms);
    } else if (property.subscription_status === "TRIAL") {
      kpi.trialProperties += 1;
    } else {
      kpi.suspendedProperties += 1;
    }

    if (property.subscription_status !== "SUSPENDED") {
      const remaining = daysUntil(propertyDueAt(property), now);
      if (remaining !== null && remaining <= 7) kpi.dueSoon += 1;
    }
  }

  return { properties, kpi };
}
