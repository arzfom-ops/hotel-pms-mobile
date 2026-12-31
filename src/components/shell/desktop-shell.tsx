"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  CloudCheck,
  Command,
  Plus,
  Search,
  UnfoldVertical,
} from "lucide-react";
import { MODULES } from "@/lib/permissions";
import type { ModuleKey } from "@/lib/types";
import type { MyProperty } from "@/lib/properties";
import { initials } from "@/lib/format";
import { NAV_ICONS } from "@/components/shell/bottom-nav";
import { BusinessDateBadge } from "@/components/shell/business-date-badge";
import { PropertySwitcher } from "@/components/shell/property-switcher";
import { ShiftStatusPill } from "@/components/shell/shift-status-pill";
import type { ShiftQuickAccess } from "@/lib/shift";

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`) || (href === "/dashboard" && pathname === "/");
}

export function DesktopSidebar({
  propertyName,
  staffName,
  roleName,
  modules,
  properties = [],
}: {
  propertyName: string;
  staffName: string;
  roleName: string;
  modules: ModuleKey[];
  properties?: MyProperty[];
}) {
  const pathname = usePathname();
  const items = MODULES.filter((item) => modules.includes(item.key));

  return (
    <aside className="fixed left-0 top-0 z-50 hidden h-dvh w-64 flex-col justify-between bg-surface-container-low shadow-[0_1px_8px_rgba(0,0,0,0.04)] lg:flex">
      <div className="flex flex-col">
        <div className="bg-surface-container-lowest p-space-md pb-space-sm shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
          <div className="mb-space-xs flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-space-sm">
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-primary-container text-on-primary">
                <UnfoldVertical className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <div className="min-w-0">
                <h1 className="truncate text-headline-sm leading-tight text-on-surface">{propertyName}</h1>
                <span className="block truncate text-label-sm text-on-surface-variant">Boutique PMS</span>
              </div>
            </div>
          </div>
          {properties.length > 1 ? (
            <div className="mb-space-xs">
              <PropertySwitcher properties={properties} variant="desktop" />
            </div>
          ) : null}
          <div className="mt-space-sm flex items-center justify-between gap-2 rounded-lg bg-surface-container-low px-space-sm py-space-xs">
            <div className="flex min-w-0 items-center gap-space-xs">
              <span className="h-2 w-2 flex-shrink-0 rounded-full bg-tertiary-container" />
              <span className="truncate text-label-sm text-on-surface">Shift Front Desk</span>
            </div>
            <span className="flex-shrink-0 text-label-sm font-semibold text-secondary">Aktif</span>
          </div>
        </div>

        <div className="p-space-md pb-space-xs">
          <div className="flex w-full items-center justify-between rounded-lg bg-surface-container-lowest px-space-sm py-space-xs text-on-surface-variant shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
            <div className="flex items-center gap-space-xs">
              <Search className="h-[18px] w-[18px]" strokeWidth={1.9} />
              <span className="text-label-md">Navigasi Cepat</span>
            </div>
            <kbd className="flex items-center gap-0.5 rounded bg-surface-container px-space-xs py-0.5 font-mono text-label-sm">
              <Command className="h-3 w-3" />K
            </kbd>
          </div>
        </div>

        <nav className="flex flex-col gap-1 px-space-sm py-space-xs">
          {items.map((item) => {
            const Icon = NAV_ICONS[item.key];
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                prefetch={true}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-space-sm rounded-xl px-space-md py-space-sm text-label-lg transition-all ${
                  active
                    ? "bg-primary-container font-bold text-on-primary"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="m-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-space-xs">
            <CloudCheck className="h-[18px] w-[18px] flex-shrink-0 text-tertiary-container" strokeWidth={1.9} />
            <span className="truncate text-label-sm text-on-surface-variant">OTA Sync Aktif</span>
          </div>
          <span className="flex-shrink-0 text-label-sm text-on-surface-variant">v2.4.1</span>
        </div>
        <div className="mt-space-sm flex items-center gap-2 border-t border-surface-container pt-space-sm">
          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary text-label-sm text-on-primary">
            {initials(staffName)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-label-md text-on-surface">{staffName}</p>
            <p className="truncate text-label-sm text-on-surface-variant">{roleName}</p>
          </div>
        </div>
      </div>
    </aside>
  );
}

export function DesktopTopbar({
  propertyName,
  staffName,
  roleName,
  canBook,
  businessDate,
  wallClockDate,
  timezone,
  shiftAccess = null,
  properties = [],
}: {
  propertyName: string;
  staffName: string;
  roleName: string;
  canBook: boolean;
  businessDate: string;
  wallClockDate: string;
  timezone: string;
  shiftAccess?: ShiftQuickAccess | null;
  properties?: MyProperty[];
}) {
  return (
    <header className="fixed left-0 right-0 top-0 z-40 hidden h-16 items-center justify-between gap-space-md bg-surface/80 px-margin shadow-[0_1px_8px_rgba(0,0,0,0.04)] backdrop-blur-xl lg:left-64 lg:flex">
      <div className="flex min-w-0 items-center gap-space-sm">
        <div className="relative flex w-96 max-w-full items-center">
          <Search className="absolute left-3 h-5 w-5 text-outline" strokeWidth={1.9} />
          <input
            type="search"
            aria-label="Cari tamu, nomor kamar, atau booking"
            placeholder={`Cari tamu, kamar, booking di ${propertyName}…`}
            className="h-11 w-full rounded-lg bg-surface-container-lowest pl-10 pr-space-md text-body-sm text-on-surface shadow-[0_1px_8px_rgba(0,0,0,0.04)] outline-none transition placeholder:text-outline focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>

      <div className="flex flex-shrink-0 items-center gap-space-md">
        {properties.length > 1 ? <PropertySwitcher properties={properties} variant="desktop" /> : null}
        <BusinessDateBadge businessDate={businessDate} wallClockDate={wallClockDate} />
        {shiftAccess ? (
          <ShiftStatusPill
            access={shiftAccess}
            staffName={staffName}
            businessDate={businessDate}
            timezone={timezone}
            variant="desktop"
          />
        ) : null}
        {canBook ? (
          <Link
            href="/dashboard?new=1"
            className="flex h-11 items-center gap-space-xs rounded-lg bg-primary px-space-md text-label-lg text-on-primary shadow-[0_1px_8px_rgba(0,0,0,0.04)] transition hover:bg-primary-container"
          >
            <Plus className="h-[18px] w-[18px]" strokeWidth={2} />
            <span>Booking / Walk-in</span>
          </Link>
        ) : null}
        <Link
          href="/dashboard"
          aria-label="Notifikasi front desk"
          className="relative flex h-11 w-11 items-center justify-center rounded-lg bg-surface-container-lowest text-on-surface-variant shadow-[0_1px_8px_rgba(0,0,0,0.04)] transition hover:bg-surface-container hover:text-on-surface"
        >
          <Bell className="h-[22px] w-[22px]" strokeWidth={1.8} />
          <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-error ring-2 ring-surface-container-lowest" />
        </Link>
        <div className="flex items-center gap-space-sm pl-space-xs">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-label-sm text-on-primary">
            {initials(staffName)}
          </span>
          <div className="flex flex-col">
            <span className="text-label-lg leading-tight text-on-surface">{staffName}</span>
            <span className="text-label-sm text-on-surface-variant">{roleName}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
