import { Skeleton, SkeletonScreen } from "@/components/ui/skeleton";

export default function FinanceLoading() {
  return (
    <SkeletonScreen label="Memuat buku kas dan piutang">
      <div className="hidden lg:block space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4 py-4">
          <div className="space-y-2">
            <Skeleton className="h-3 w-36" />
            <Skeleton className="h-8 w-72" />
            <Skeleton className="h-3.5 w-80" />
          </div>
          <Skeleton className="h-11 w-80 rounded-xl" />
        </div>
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
          <div className="space-y-4">
            <div className="rounded-xl bg-surface-container-lowest p-6 shadow-md">
              <div className="flex items-center gap-3">
                <Skeleton className="h-12 w-12 rounded-xl" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-64" />
                </div>
              </div>
              <Skeleton className="mt-4 h-16 w-full rounded-xl" />
              <div className="mt-4 space-y-2">
                {[0, 1, 2, 3].map((index) => (
                  <Skeleton key={index} className="h-12 w-full rounded-lg" />
                ))}
              </div>
              <Skeleton className="mt-4 h-16 w-full rounded-xl" />
              <Skeleton className="mt-4 h-11 w-full rounded-xl" />
            </div>
          </div>
          <div className="rounded-xl bg-surface-container-lowest p-6 shadow-md">
            <Skeleton className="h-5 w-64" />
            <Skeleton className="mt-2 h-3 w-72" />
            <div className="mt-4 space-y-3">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-32 w-full rounded-xl" />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4 lg:hidden">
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
      </div>
    </SkeletonScreen>
  );
}
