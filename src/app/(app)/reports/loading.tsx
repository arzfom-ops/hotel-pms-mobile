import { Skeleton, SkeletonScreen } from "@/components/ui/skeleton";

export default function ReportsLoading() {
  return (
    <SkeletonScreen label="Memuat laporan properti">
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
    </SkeletonScreen>
  );
}
