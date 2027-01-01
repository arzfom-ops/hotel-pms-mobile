"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import type { ShiftQuickAccess } from "@/lib/shift";
import type { MyProperty } from "@/lib/properties";
import { BusinessDateBadge } from "@/components/shell/business-date-badge";
import { ProfileMenu } from "@/components/shell/profile-menu";
import { PropertySwitcher } from "@/components/shell/property-switcher";
import { ShiftStatusPill } from "@/components/shell/shift-status-pill";

const TITLES: { match: string; title: string }[] = [
  { match: "/rooms", title: "Rooms" },
  { match: "/finance", title: "Finance" },
  { match: "/reports", title: "Reports" },
  { match: "/settings", title: "Settings" },
  { match: "/reservations", title: "Folio" },
  { match: "/dashboard", title: "Today" },
];

export function AppHeader({
  propertyName,
  staffName,
  staffEmail,
  roleName,
  businessDate,
  wallClockDate,
  timezone,
  shiftAccess = null,
  properties = [],
  isDemo = false,
  unread = true,
}: {
  propertyName: string;
  staffName: string;
  staffEmail: string;
  roleName: string;
  businessDate: string;
  wallClockDate: string;
  timezone: string;
  shiftAccess?: ShiftQuickAccess | null;
  properties?: MyProperty[];
  isDemo?: boolean;
  unread?: boolean;
}) {
  const pathname = usePathname();
  const title = TITLES.find((item) => pathname.startsWith(item.match))?.title ?? "Hotel PMS";
  const canSwitch = properties.length > 1;

  return (
    <header className="fixed left-1/2 top-0 z-50 w-full max-w-[430px] -translate-x-1/2 bg-surface-container-lowest/90 pt-safe shadow-[0_1px_8px_rgba(0,0,0,0.04)] backdrop-blur-xl lg:hidden">
      <div className="flex h-14 items-center justify-between gap-space-sm px-margin-mobile">
        <div className="flex min-w-0 flex-col justify-center">
          {canSwitch ? (
            <PropertySwitcher properties={properties} variant="mobile" />
          ) : (
            <span className="truncate text-label-sm uppercase tracking-wider text-on-surface-variant">
              {propertyName}
            </span>
          )}
          <h1 className="truncate text-headline-sm text-on-surface">{title}</h1>
        </div>
        <div className="flex flex-shrink-0 items-center gap-space-xs">
          <Link
            href="/dashboard"
            aria-label="Notifications"
            className="relative flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:text-on-surface"
          >
            <Bell className="h-[22px] w-[22px]" strokeWidth={1.8} />
            {unread ? (
              <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-error ring-2 ring-surface-container-lowest" />
            ) : null}
          </Link>
          <ProfileMenu
            staffName={staffName}
            staffEmail={staffEmail}
            roleName={roleName}
            propertyName={propertyName}
            isDemo={isDemo}
            variant="mobile"
          />
        </div>
      </div>
      <div className="flex items-center justify-between gap-space-xs px-margin-mobile pb-2">
        <BusinessDateBadge businessDate={businessDate} wallClockDate={wallClockDate} />
        {shiftAccess ? (
          <ShiftStatusPill
            access={shiftAccess}
            staffName={staffName}
            businessDate={businessDate}
            timezone={timezone}
            variant="mobile"
          />
        ) : null}
      </div>
    </header>
  );
}
