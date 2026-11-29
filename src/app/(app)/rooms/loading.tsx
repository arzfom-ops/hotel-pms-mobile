import { Skeleton, SkeletonScreen } from "@/components/ui/skeleton";

export default function RoomsLoading() {
  return (
    <SkeletonScreen label="Memuat daftar kamar">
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
    </SkeletonScreen>
  );
}
