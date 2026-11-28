import { Info } from "lucide-react";
import { BottomNav, Sidebar } from "@/components/shell/bottom-nav";
import { allowedModules } from "@/lib/permissions";
import { requireViewer } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  const modules = allowedModules(viewer.permissions);

  return (
    <div className="min-h-dvh bg-canvas">
      <Sidebar
        modules={modules}
        propertyName={viewer.property.name}
        roleName={viewer.role.name}
        staffName={viewer.staff.full_name}
      />

      <div className="lg:pl-60">
        <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-canvas sm:border-x sm:border-line/60 lg:max-w-4xl lg:border-0">
          {viewer.isDemo ? (
            <div className="flex items-start gap-2 bg-amber-50 px-4 py-2 text-[11px] font-medium text-amber-800 lg:rounded-b-xl lg:px-6">
              <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
              <p>
                Demo workspace with seeded data — actions are read-only. Add Supabase keys in{" "}
                <code className="rounded bg-amber-100 px-1">.env.local</code> to go live.
              </p>
            </div>
          ) : null}

          <main className="flex-1 px-4 pb-28 pt-4 lg:px-8 lg:pb-12 lg:pt-8">{children}</main>
        </div>
      </div>

      <BottomNav modules={modules} />
    </div>
  );
}
