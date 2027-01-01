import { Info } from "lucide-react";
import { AppHeader } from "@/components/shell/app-header";
import { BottomNav } from "@/components/shell/bottom-nav";
import { DesktopSidebar, DesktopTopbar } from "@/components/shell/desktop-shell";
import { SubscriptionBlockedScreen } from "@/components/billing/subscription-gate";
import { subscriptionBlockReason, subscriptionOf } from "@/lib/billing";
import { allowedModules, can } from "@/lib/permissions";
import { requireViewer } from "@/lib/auth";
import { todayInTz } from "@/lib/format";
import { ensureAutoNightAudit } from "@/lib/night-audit";
import { getMyProperties } from "@/lib/properties";
import { getShiftQuickAccess } from "@/lib/data";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();

  // AUTO Night Audit properties roll the hotel day themselves at local
  // midnight. Catch up before any business-date-dependent data is read, so a
  // morning shift always opens the app on the correct business date.
  await ensureAutoNightAudit(viewer);

  // Branches this account may work in. Demo Mode has no memberships, so the
  // switcher stays hidden and the seeded workspace is unchanged.
  const properties = viewer.isDemo ? [] : await getMyProperties();

  // Demo Mode never touches the billing gate: the seeded workspace must stay
  // fully explorable regardless of any subscription column.
  const subscription = subscriptionOf(viewer.property);
  const blocked = viewer.isDemo ? null : subscriptionBlockReason(subscription);
  if (blocked) {
    return (
      <SubscriptionBlockedScreen
        propertyName={viewer.property.name}
        subscription={subscription}
        reason={blocked}
        properties={properties}
      />
    );
  }

  const modules = allowedModules(viewer.permissions);
  const canBook = can(viewer.permissions, "fo.actions");
  const canCashierShift = canBook || can(viewer.permissions, "finance");
  const wallClockDate = todayInTz(viewer.property.timezone);
  const businessDate = viewer.property.current_business_date || wallClockDate;
  const shiftAccess = canCashierShift ? await getShiftQuickAccess(viewer) : null;

  return (
    <div className="min-h-dvh bg-background">
      <DesktopSidebar
        propertyName={viewer.property.name}
        staffName={viewer.staff.full_name}
        roleName={viewer.role.name}
        modules={modules}
        properties={properties}
      />

      <div className="lg:pl-64">
        <AppHeader
          propertyName={viewer.property.name}
          staffName={viewer.staff.full_name}
          staffEmail={viewer.staff.email}
          roleName={viewer.role.name}
          businessDate={businessDate}
          wallClockDate={wallClockDate}
          timezone={viewer.property.timezone}
          shiftAccess={shiftAccess}
          properties={properties}
          isDemo={viewer.isDemo}
        />
        <DesktopTopbar
          propertyName={viewer.property.name}
          staffName={viewer.staff.full_name}
          staffEmail={viewer.staff.email}
          roleName={viewer.role.name}
          canBook={canBook}
          businessDate={businessDate}
          wallClockDate={wallClockDate}
          timezone={viewer.property.timezone}
          shiftAccess={shiftAccess}
          properties={properties}
          isDemo={viewer.isDemo}
        />

        <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-background shadow-[0_0_48px_rgba(11,28,48,0.08)] lg:mx-0 lg:min-h-0 lg:max-w-none lg:shadow-none">
          <main className="flex-1 px-margin-mobile pb-28 pt-[calc(6.5rem+env(safe-area-inset-top,0px))] lg:px-margin lg:pb-12 lg:pt-[calc(4rem+1.5rem)]">
            {viewer.isDemo ? (
              <div className="mb-space-md flex items-start gap-2 rounded-xl bg-surface-container-high px-3 py-2 text-label-sm text-on-surface-variant">
                <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary" />
                <p>
                  Demo workspace with seeded data — actions are read-only. Add Supabase keys in{" "}
                  <code className="rounded bg-surface-container-lowest px-1">.env.local</code> to go live.
                </p>
              </div>
            ) : null}

            {children}
          </main>

          <BottomNav modules={modules} />
        </div>
      </div>
    </div>
  );
}
