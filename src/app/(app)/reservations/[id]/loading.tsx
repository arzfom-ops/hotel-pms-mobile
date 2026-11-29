import { Skeleton, SkeletonScreen } from "@/components/ui/skeleton";

export default function FolioLoading() {
  return (
    <SkeletonScreen label="Memuat folio tamu">
      <div className="flex items-center justify-between gap-2 pb-1">
        <div className="flex min-w-0 items-center gap-1">
          <Skeleton className="h-10 w-10 flex-shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-col gap-1.5">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-32" />
          </div>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1">
          <Skeleton className="h-9 w-9 rounded-full" />
          <Skeleton className="h-9 w-9 rounded-full" />
        </div>
      </div>

      <section className="rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
        <div className="flex items-start justify-between gap-2 pb-space-sm">
          <div className="min-w-0 space-y-1.5">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-8 w-40" />
          </div>
          <Skeleton className="h-6 w-20 flex-shrink-0 rounded-full" />
        </div>
        <div className="mb-space-sm grid grid-cols-3 gap-2 rounded-lg bg-surface-container-low p-space-sm">
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex min-w-0 flex-col gap-1">
              <Skeleton className="h-2.5 w-12" />
              <Skeleton className="h-3.5 w-16" />
            </div>
          ))}
        </div>
        <Skeleton className="h-2 w-full rounded-full" />
        <div className="mt-1.5 flex items-center justify-between">
          <Skeleton className="h-2.5 w-20" />
          <Skeleton className="h-2.5 w-16" />
        </div>
      </section>

      <div className="flex items-center gap-2 overflow-hidden pb-1">
        <Skeleton className="h-8 w-20 flex-shrink-0 rounded-full" />
        <Skeleton className="h-8 w-24 flex-shrink-0 rounded-full" />
        <Skeleton className="h-8 w-20 flex-shrink-0 rounded-full" />
      </div>

      <section className="rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
        <div className="flex items-start justify-between gap-2 pb-space-sm">
          <div className="min-w-0 space-y-1.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-36" />
          </div>
          <Skeleton className="h-5 w-12 flex-shrink-0 rounded-full" />
        </div>
        <div className="flex flex-col gap-2.5">
          {[0, 1, 2, 3, 4].map((index) => (
            <div
              key={index}
              className="flex items-start justify-between gap-2 rounded-lg bg-surface-container-low/50 p-2.5"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-2.5 w-20" />
              </div>
              <Skeleton className="h-3.5 w-16 flex-shrink-0" />
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between rounded-lg bg-surface-container-low p-2.5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3.5 w-20" />
        </div>
      </section>
    </SkeletonScreen>
  );
}
