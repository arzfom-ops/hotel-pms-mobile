import { Skeleton, SkeletonScreen } from "@/components/ui/skeleton";

export default function DashboardLoading() {
  return (
    <SkeletonScreen label="Memuat ringkasan hari ini">
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Skeleton className="h-5 w-36 rounded-full" />
          <Skeleton className="h-3.5 w-48" />
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          <Skeleton className="h-10 w-10 rounded-xl" />
          <Skeleton className="h-10 w-24 rounded-xl" />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Skeleton className="h-11 flex-1 rounded-xl" />
        <Skeleton className="h-11 w-11 flex-shrink-0 rounded-xl" />
      </div>

      <div className="flex items-center gap-2 overflow-hidden py-0.5">
        <Skeleton className="h-9 w-24 flex-shrink-0 rounded-full" />
        <Skeleton className="h-9 w-28 flex-shrink-0 rounded-full" />
        <Skeleton className="h-9 w-28 flex-shrink-0 rounded-full" />
        <Skeleton className="h-9 w-20 flex-shrink-0 rounded-full" />
      </div>

      <div className="flex flex-col gap-2 rounded-xl bg-surface-container-lowest p-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-3.5 w-24" />
        </div>
        <Skeleton className="h-2 w-full rounded-full" />
      </div>

      {[0, 1, 2].map((index) => (
        <div key={index} className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="h-5 w-16 flex-shrink-0 rounded-full" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-7 w-28 rounded-lg" />
            <Skeleton className="h-7 w-40 rounded-lg" />
          </div>
          <Skeleton className="h-8 w-full rounded-lg" />
          <div className="flex items-center gap-2 pt-1">
            <Skeleton className="h-11 flex-1 rounded-xl" />
            <Skeleton className="h-11 w-11 flex-shrink-0 rounded-lg" />
            <Skeleton className="h-11 w-11 flex-shrink-0 rounded-lg" />
          </div>
        </div>
      ))}
    </SkeletonScreen>
  );
}
