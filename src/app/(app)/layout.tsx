import { Info } from "lucide-react";
import { AppHeader } from "@/components/shell/app-header";
import { BottomNav } from "@/components/shell/bottom-nav";
import { allowedModules } from "@/lib/permissions";
import { requireViewer } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  const modules = allowedModules(viewer.permissions);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-background shadow-[0_0_48px_rgba(11,28,48,0.08)]">
      <AppHeader propertyName={viewer.property.name} staffName={viewer.staff.full_name} />

      <main className="flex-1 px-margin-mobile pb-28 pt-[calc(4.5rem+env(safe-area-inset-top,0px))]">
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
  );
}
