"use client";

import { useEffect, useState } from "react";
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
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const items = MODULES.filter((item) => modules.includes(item.key));
  if (items.length === 0) return null;

  const activeHref = pendingHref ?? pathname;

  return (
    <nav className="fixed bottom-0 left-1/2 z-50 w-full max-w-[430px] -translate-x-1/2 bg-surface-container-lowest/95 pb-safe shadow-[0_-2px_12px_rgba(0,0,0,0.04)] backdrop-blur-xl lg:hidden">
      <ul className="flex h-16 items-center justify-around px-space-xs">
        {items.map((item) => {
          const Icon = NAV_ICONS[item.key];
          const active = isActive(activeHref, item.href);
          return (
            <li key={item.key} className="flex-1">
              <Link
                href={item.href}
                prefetch={true}
                onClick={() => setPendingHref(item.href)}
                aria-current={active ? "page" : undefined}
                className={`mx-auto flex h-12 w-16 flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? "text-primary-container" : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.3 : 1.8} />
                <span className="text-label-sm">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
