import { Skeleton, SkeletonScreen } from "@/components/ui/skeleton";

export default function ReportsLoading() {
  return (
    <SkeletonScreen label="Memuat laporan properti">
      <div className="hidden lg:block space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4 py-4">
          <div className="space-y-2">
            <Skeleton className="h-3 w-36" />
            <Skeleton className="h-8 w-80" />
            <Skeleton className="h-3.5 w-64" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-10 w-32 rounded-lg" />
            <Skeleton className="h-10 w-28 rounded-lg" />
          </div>
        </div>
        <Skeleton className="h-12 w-full rounded-xl" />
        <Skeleton className="h-12 w-full rounded-xl" />
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="min-h-[128px] rounded-xl bg-surface-container-lowest p-4 shadow-sm">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-4 h-8 w-28" />
              <Skeleton className="mt-2 h-3 w-20" />
            </div>
          ))}
        </section>
        <div className="grid grid-cols-12 gap-4">
          <div className="col-span-7 rounded-xl bg-surface-container-lowest p-4 shadow-sm">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="mt-4 h-48 w-full rounded-lg" />
          </div>
          <div className="col-span-5 rounded-xl bg-surface-container-lowest p-4 shadow-sm">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="mt-4 h-3 w-full rounded-full" />
            <div className="mt-4 space-y-2">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-10 w-full rounded-lg" />
              ))}
            </div>
          </div>
        </div>
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>

      <div className="space-y-4 lg:hidden">
      <section className="flex items-center justify-between gap-space-sm pt-1">
        <div className="min-w-0 space-y-1.5">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-5 w-44" />
        </div>
        <Skeleton className="h-10 w-28 flex-shrink-0 rounded-lg" />
      </section>

      <Skeleton className="h-11 w-full rounded-xl" />

      <div className="space-y-2">
        <div className="flex items-center gap-1.5 overflow-hidden">
          <Skeleton className="h-6 w-16 flex-shrink-0 rounded-full" />
          <Skeleton className="h-6 w-20 flex-shrink-0 rounded-full" />
          <Skeleton className="h-6 w-20 flex-shrink-0 rounded-full" />
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-surface-container-lowest p-2.5 shadow-sm">
          <Skeleton className="h-8 flex-1 rounded-lg" />
          <Skeleton className="h-8 flex-1 rounded-lg" />
        </div>
      </div>

      <section className="grid grid-cols-2 gap-gutter-mobile">
        {[0, 1, 2, 3].map((index) => (
          <div
            key={index}
            className="flex min-h-[110px] flex-col justify-between rounded-xl bg-surface-container-lowest p-3.5 shadow-sm"
          >
            <div className="flex items-start justify-between gap-1">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-6 w-6 rounded-md" />
            </div>
            <div className="mt-2 space-y-1.5">
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-2.5 w-16" />
            </div>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-4 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1.5">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-48" />
          </div>
          <Skeleton className="h-5 w-14 flex-shrink-0 rounded-full" />
        </div>
        <div className="flex h-24 w-full items-end gap-1.5 pt-1">
          {[40, 65, 30, 80, 55, 70, 45, 90, 60, 75].map((height, index) => (
            <Skeleton key={index} className="flex-1 rounded-t-sm" style={{ height: `${height}%` }} />
          ))}
        </div>
      </section>
      </div>
    </SkeletonScreen>
  );
}
