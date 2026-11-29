import { Skeleton, SkeletonScreen } from "@/components/ui/skeleton";

export default function FinanceLoading() {
  return (
    <SkeletonScreen label="Memuat buku kas dan piutang">
      <div className="flex items-center justify-between gap-2 px-space-xs pt-1">
        <Skeleton className="h-3.5 w-52" />
        <Skeleton className="h-6 w-20 flex-shrink-0 rounded-full" />
      </div>

      <div className="flex w-full items-center gap-1 rounded-xl bg-surface-container-high p-1 shadow-sm">
        <Skeleton className="h-9 flex-1 rounded-lg" />
        <Skeleton className="h-9 flex-1 rounded-lg" />
      </div>

      <section className="space-y-3 rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
        <div className="flex items-start justify-between gap-space-sm">
          <div className="min-w-0 space-y-1.5">
            <Skeleton className="h-4 w-40 rounded-full" />
            <Skeleton className="h-3.5 w-32" />
          </div>
          <Skeleton className="h-5 w-16 flex-shrink-0 rounded-full" />
        </div>
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-container-low p-2.5">
          {[0, 1, 2].map((index) => (
            <div key={index} className="min-w-0 space-y-1">
              <Skeleton className="h-2.5 w-12" />
              <Skeleton className="h-3.5 w-16" />
            </div>
          ))}
        </div>
        <Skeleton className="h-10 w-full rounded-xl" />
        <div className="flex flex-wrap gap-1.5">
          <Skeleton className="h-8 w-16 rounded-lg" />
          <Skeleton className="h-8 w-16 rounded-lg" />
          <Skeleton className="h-8 w-16 rounded-lg" />
        </div>
      </section>

      {[0, 1].map((index) => (
        <div key={index} className="flex flex-col gap-2.5 rounded-xl bg-surface-container-lowest p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="h-5 w-14 flex-shrink-0 rounded-full" />
          </div>
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-container-low p-2.5">
            {[0, 1, 2].map((cell) => (
              <div key={cell} className="min-w-0 space-y-1">
                <Skeleton className="h-2.5 w-10" />
                <Skeleton className="h-3.5 w-14" />
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-9 w-28 rounded-lg" />
          </div>
        </div>
      ))}
    </SkeletonScreen>
  );
}
