import type { ModuleKey, Permission } from "./types";

export const ALL_PERMISSIONS: { key: Permission; label: string; group: string }[] = [
  { key: "today", label: "Today dashboard", group: "Modules" },
  { key: "rooms", label: "Rooms grid", group: "Modules" },
  { key: "finance", label: "Finance & cashier", group: "Modules" },
  { key: "reports", label: "Reports", group: "Modules" },
  { key: "settings", label: "Settings", group: "Modules" },
  { key: "fo.actions", label: "Front office actions (check-in / out)", group: "Actions" },
  { key: "hk.actions", label: "Housekeeping actions (clean / OOO)", group: "Actions" },
  { key: "finance.verify", label: "Verify shift handover & settle OTA", group: "Actions" },
  { key: "settings.manage", label: "Manage property & master data", group: "Actions" },
  { key: "reports.export", label: "Export report CSV", group: "Actions" },
  { key: "night_audit", label: "Jalankan Night Audit / Tutup Hari", group: "Actions" },
];

export const MODULES: {
  key: ModuleKey;
  label: string;
  href: string;
  permission: Permission;
}[] = [
  { key: "today", label: "Today", href: "/dashboard", permission: "today" },
  { key: "rooms", label: "Rooms", href: "/rooms", permission: "rooms" },
  { key: "finance", label: "Finance", href: "/finance", permission: "finance" },
  { key: "reports", label: "Reports", href: "/reports", permission: "reports" },
  { key: "settings", label: "Settings", href: "/settings", permission: "settings" },
];

export function can(permissions: string[], permission: Permission | string): boolean {
  return permissions.includes(permission);
}

export function allowedModules(permissions: string[]): ModuleKey[] {
  return MODULES.filter((m) => can(permissions, m.permission)).map((m) => m.key);
}

export function normalisePermissions(input: string[]): Permission[] {
  const allowed = new Set<string>(ALL_PERMISSIONS.map((p) => p.key));
  return input.filter((p): p is Permission => allowed.has(p));
}
