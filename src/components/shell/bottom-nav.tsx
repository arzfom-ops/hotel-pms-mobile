"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, BedDouble, CalendarDays, Settings, Wallet } from "lucide-react";
import { MODULES } from "@/lib/permissions";
import type { ModuleKey } from "@/lib/types";

export const NAV_ICONS: Record<ModuleKey, typeof CalendarDays> = {
  today: CalendarDays,
  rooms: BedDouble,
  finance: Wallet,
  reports: BarChart3,
  settings: Settings,
};

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`) || (href === "/dashboard" && pathname === "/");
}

export function BottomNav({ modules }: { modules: ModuleKey[] }) {
  const pathname = usePathname();
  const items = MODULES.filter((item) => modules.includes(item.key));
  if (items.length === 0) return null;

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-safe backdrop-blur-xl lg:hidden">
      <ul
        className="mx-auto grid w-full max-w-md items-stretch px-1 pt-1"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map((item) => {
          const Icon = NAV_ICONS[item.key];
          const active = isActive(pathname, item.href);
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold transition ${
                  active ? "text-primary" : "text-slate-400 hover:text-slate-600"
                }`}
              >
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full transition ${
                    active ? "bg-primary-soft" : ""
                  }`}
                >
                  <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.4 : 2} />
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Sidebar({
  modules,
  propertyName,
  roleName,
  staffName,
}: {
  modules: ModuleKey[];
  propertyName: string;
  roleName: string;
  staffName: string;
}) {
  const pathname = usePathname();
  const items = MODULES.filter((item) => modules.includes(item.key));

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-line bg-surface px-4 py-6 lg:flex">
      <div className="flex items-center gap-2 px-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-sm font-bold text-white">
          HP
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink">{propertyName}</p>
          <p className="truncate text-[11px] text-muted">Hotel PMS</p>
        </div>
      </div>

      <nav className="mt-8 flex-1">
        <ul className="space-y-1">
          {items.map((item) => {
            const Icon = NAV_ICONS[item.key];
            const active = isActive(pathname, item.href);
            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    active ? "bg-primary-soft text-primary" : "text-slate-500 hover:bg-slate-50 hover:text-ink"
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.4 : 2} />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="rounded-xl bg-canvas px-3 py-3">
        <p className="truncate text-xs font-semibold text-ink">{staffName}</p>
        <p className="truncate text-[11px] text-muted">{roleName}</p>
      </div>
    </aside>
  );
}
