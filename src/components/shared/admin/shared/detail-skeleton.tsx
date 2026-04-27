import { Skeleton } from "@/components/ui/skeleton";

interface DetailPageSkeletonProps {
  tabCount?: number;
  sectionCount?: number;
}

export function DetailPageSkeleton({
  tabCount = 3,
  sectionCount = 2,
}: DetailPageSkeletonProps) {
  return (
    <div className="container mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <Skeleton className="h-11 w-11 rounded-xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-3.5 w-72" />
        </div>
      </div>

      {tabCount > 0 && (
        <div className="border-b border-border/60">
          <div className="flex gap-6 -mb-px">
            {Array.from({ length: tabCount }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-20" />
            ))}
          </div>
        </div>
      )}

      <div className="space-y-10 pt-2">
        {Array.from({ length: sectionCount }).map((_, i) => (
          <section
            key={i}
            className="grid gap-x-12 gap-y-4 md:grid-cols-[260px_1fr]"
          >
            <div className="space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3.5 w-48" />
            </div>
            <div className="space-y-3">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-2/3" />
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
