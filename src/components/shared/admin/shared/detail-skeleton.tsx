import { Skeleton } from "@/components/ui/skeleton";

interface DetailPageSkeletonProps {
  tabCount?: number;
  sectionCount?: number;
}

export function DetailPageSkeleton({
  tabCount = 4,
  sectionCount = 4,
}: DetailPageSkeletonProps) {
  return (
    <div className="container mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-[18px] w-56" />
          <Skeleton className="h-3.5 w-72" />
        </div>
      </div>

      {tabCount > 0 && (
        <div className="border-b border-border/60">
          <div className="flex gap-1 -mb-px">
            {Array.from({ length: tabCount }, (_, i) => `tab-${i}`).map(
              (key) => (
                <Skeleton key={key} className="h-9 w-20 rounded-md" />
              ),
            )}
          </div>
        </div>
      )}

      <div className="space-y-8 pt-2">
        {Array.from({ length: sectionCount }, (_, i) => `section-${i}`).map(
          (key, index) => (
            <div key={key}>
              {index > 0 && <div className="mb-8 h-px w-full bg-border" />}
              <section className="grid gap-x-12 gap-y-4 md:grid-cols-[260px_1fr]">
                <div className="space-y-2">
                  <Skeleton className="h-3.5 w-32" />
                  <Skeleton className="h-3.5 w-48" />
                </div>
                <div className="space-y-3">
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-9 w-2/3" />
                </div>
              </section>
            </div>
          ),
        )}
      </div>
    </div>
  );
}
