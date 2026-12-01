"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { initials } from "@/lib/format";
import { BusinessDateBadge } from "@/components/shell/business-date-badge";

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
  businessDate,
  wallClockDate,
  unread = true,
}: {
  propertyName: string;
  staffName: string;
  businessDate: string;
  wallClockDate: string;
  unread?: boolean;
}) {
  const pathname = usePathname();
  const title = TITLES.find((item) => pathname.startsWith(item.match))?.title ?? "Hotel PMS";

  return (
    <header className="fixed left-1/2 top-0 z-50 w-full max-w-[430px] -translate-x-1/2 bg-surface-container-lowest/90 pt-safe shadow-[0_1px_8px_rgba(0,0,0,0.04)] backdrop-blur-xl lg:hidden">
      <div className="flex h-16 items-center justify-between px-margin-mobile">
        <div className="flex min-w-0 flex-col pr-space-sm">
          <span className="truncate text-label-sm uppercase tracking-wider text-on-surface-variant">
            {propertyName}
          </span>
          <div className="flex min-w-0 items-center gap-1.5">
            <h1 className="truncate text-headline-sm text-on-surface">{title}</h1>
            <BusinessDateBadge businessDate={businessDate} wallClockDate={wallClockDate} />
          </div>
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
          <div
            className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-label-sm text-on-primary"
            title={staffName}
          >
            {initials(staffName)}
          </div>
        </div>
      </div>
    </header>
  );
}
