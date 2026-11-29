import { Skeleton, SkeletonScreen } from "@/components/ui/skeleton";

export default function SettingsLoading() {
  return (
    <SkeletonScreen label="Memuat konfigurasi properti">
      <div className="hidden lg:block space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4 py-4">
          <div className="space-y-2">
            <Skeleton className="h-3 w-36" />
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-3.5 w-56" />
          </div>
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[240px_1fr]">
          <aside className="space-y-1 rounded-xl bg-surface-container-lowest p-2 shadow-sm">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <Skeleton key={index} className="h-10 w-full rounded-lg" />
            ))}
          </aside>
          <div className="space-y-4">
            <Skeleton className="h-72 w-full rounded-xl" />
            <div className="grid grid-cols-4 gap-2">
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} className="h-24 w-full rounded-xl" />
              ))}
            </div>
            <Skeleton className="h-40 w-full rounded-xl" />
          </div>
        </div>
      </div>

      <div className="space-y-4 lg:hidden">
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="min-w-0 space-y-1.5">
          <Skeleton className="h-3 w-36" />
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3 w-52" />
        </div>
        <Skeleton className="h-5 w-16 flex-shrink-0 rounded-full" />
      </div>

      <div className="flex gap-1.5 overflow-hidden">
        <Skeleton className="h-9 w-20 flex-shrink-0 rounded-full" />
        <Skeleton className="h-9 w-24 flex-shrink-0 rounded-full" />
        <Skeleton className="h-9 w-20 flex-shrink-0 rounded-full" />
        <Skeleton className="h-9 w-20 flex-shrink-0 rounded-full" />
      </div>

      <section className="rounded-xl bg-surface-container-lowest p-3.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Skeleton className="h-7 w-7 rounded-lg" />
            <Skeleton className="h-4 w-28" />
          </div>
          <Skeleton className="h-5 w-14 rounded-full" />
        </div>
        <div className="mt-2 flex items-center gap-2">
          <Skeleton className="h-3 flex-1" />
          <Skeleton className="h-3 w-16" />
        </div>
      </section>

      <div className="space-y-2">
        {[0, 1, 2].map((index) => (
          <section key={index} className="rounded-xl bg-surface-container-lowest p-3.5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1.5">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-5 w-12 flex-shrink-0 rounded-full" />
            </div>
            <div className="mt-2.5 flex gap-2">
              <Skeleton className="h-9 w-20 rounded-lg" />
              <Skeleton className="h-9 w-20 rounded-lg" />
            </div>
          </section>
        ))}
      </div>

      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-16" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="rounded-xl bg-surface-container-lowest p-3 shadow-sm">
              <div className="flex items-center justify-between gap-1">
                <Skeleton className="h-3.5 w-14" />
                <Skeleton className="h-4 w-4 rounded-full" />
              </div>
              <Skeleton className="mt-1.5 h-3 w-20" />
            </div>
          ))}
        </div>
      </section>
      </div>
    </SkeletonScreen>
  );
}
