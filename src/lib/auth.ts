import { cache } from "react";
import { redirect } from "next/navigation";
import { can, MODULES } from "./permissions";
import { createDemoDataset } from "./demo-data";
import { isSupabaseConfigured, createSupabaseServerClient } from "./supabase/server";
import { nightAuditModeOf } from "./timezones";
import type { ModuleKey, Property, Role, StaffMember } from "./types";

export interface Viewer {
  userId: string;
  staff: StaffMember;
  property: Property;
  role: Role;
  permissions: string[];
  isDemo: boolean;
}

export function demoViewer(): Viewer {
  const dataset = createDemoDataset();
  const role = dataset.roles.find((item) => item.is_system_owner) ?? dataset.roles[0];
  return {
    userId: dataset.currentStaff.id,
    staff: dataset.currentStaff,
    property: dataset.property,
    role,
    permissions: role.permissions,
    isDemo: true,
  };
}

// Cached per request so the layout and page share one staff/property/role lookup.
export const getViewer = cache(async (): Promise<Viewer | null> => {
  if (!isSupabaseConfigured()) return demoViewer();

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: staffRow } = await supabase
    .from("staff")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (!staffRow) return null;

  const [{ data: roleRow }, { data: propertyRow }] = await Promise.all([
    supabase.from("roles").select("*").eq("id", staffRow.role_id).maybeSingle(),
    supabase.from("properties").select("*").eq("id", staffRow.property_id).maybeSingle(),
  ]);
  if (!roleRow || !propertyRow) return null;

  const staff = staffRow as unknown as StaffMember;
  const role = roleRow as unknown as Role;
  // A database without migration 0021 has no night_audit_mode column yet.
  const property = {
    ...(propertyRow as unknown as Property),
    night_audit_mode: nightAuditModeOf((propertyRow as { night_audit_mode?: string | null }).night_audit_mode),
  };

  return {
    userId: user.id,
    staff,
    property,
    role,
    permissions: Array.isArray(role.permissions) ? role.permissions : [],
    isDemo: false,
  };
});

export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  return viewer;
}

export function requireModule(viewer: Viewer, module: ModuleKey): void {
  if (can(viewer.permissions, module)) return;
  const fallback = MODULES.find((item) => can(viewer.permissions, item.permission));
  redirect(fallback ? fallback.href : "/login");
}

export function requireAction(viewer: Viewer, action: string): void {
  if (can(viewer.permissions, action)) return;
  redirect("/dashboard?error=forbidden");
}
