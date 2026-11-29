import { Skeleton, SkeletonScreen } from "@/components/ui/skeleton";

export default function SettingsLoading() {
  return (
    <SkeletonScreen label="Memuat konfigurasi properti">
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
    </SkeletonScreen>
  );
}
