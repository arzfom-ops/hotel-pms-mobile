import { Skeleton, SkeletonScreen } from "@/components/ui/skeleton";

export default function RoomsLoading() {
  return (
    <SkeletonScreen label="Memuat daftar kamar">
      <div className="hidden lg:block space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4 py-4">
          <div className="space-y-2">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-3.5 w-72" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-10 w-64 rounded-lg" />
            <Skeleton className="h-10 w-28 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((index) => (
            <div key={index} className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-2 h-7 w-14" />
              <Skeleton className="mt-1 h-3 w-24" />
            </div>
          ))}
        </div>
        <Skeleton className="h-14 w-full rounded-xl" />
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="space-y-4 xl:col-span-8">
            {[0, 1].map((floor) => (
              <div key={floor} className="space-y-2">
                <Skeleton className="h-4 w-32" />
                <div className="grid grid-cols-5 gap-2">
                  {Array.from({ length: 10 }).map((_, index) => (
                    <Skeleton key={index} className="h-24 w-full rounded-xl" />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="xl:col-span-4">
            <Skeleton className="h-96 w-full rounded-2xl" />
          </div>
        </div>
      </div>

      <div className="space-y-3 lg:hidden">
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-3.5 w-56" />
        </div>
        <div className="flex flex-shrink-0 items-center gap-1.5">
          <Skeleton className="h-9 w-9 rounded-xl" />
          <Skeleton className="h-9 w-9 rounded-xl" />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Skeleton className="h-8 w-32 rounded-lg" />
        <Skeleton className="h-8 w-32 rounded-lg" />
        <Skeleton className="ml-auto h-3.5 w-16" />
      </div>

      <div className="flex items-center gap-1.5 overflow-hidden py-0.5">
        <Skeleton className="h-6 w-20 flex-shrink-0 rounded-full" />
        <Skeleton className="h-6 w-16 flex-shrink-0 rounded-full" />
        <Skeleton className="h-6 w-16 flex-shrink-0 rounded-full" />
        <Skeleton className="h-6 w-16 flex-shrink-0 rounded-full" />
        <Skeleton className="h-6 w-16 flex-shrink-0 rounded-full" />
      </div>

      <div className="grid grid-cols-4 gap-2">
        {Array.from({ length: 12 }).map((_, index) => (
          <div
            key={index}
            className="flex h-20 flex-col justify-between rounded-xl bg-surface-container-lowest p-2 shadow-sm"
          >
            <Skeleton className="mb-1 h-1 w-full rounded-full" />
            <Skeleton className="h-4 w-8" />
            <div className="mt-auto flex w-full items-center justify-between">
              <Skeleton className="h-3 w-8" />
              <Skeleton className="h-3 w-3 rounded-full" />
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-1.5 pt-1">
        <Skeleton className="h-6 w-16 rounded-full" />
        <Skeleton className="h-6 w-16 rounded-full" />
        <Skeleton className="h-6 w-16 rounded-full" />
      </div>
      </div>
    </SkeletonScreen>
  );
}
