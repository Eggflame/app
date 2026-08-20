import { Skeleton } from "@/components/ui/skeleton";

function MediaRowSkeleton() {
  return (
    <div className="flex items-center gap-3 border-t py-3 first:border-t-0 first:pt-0">
      <Skeleton className="size-[34px] shrink-0 rounded-md" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Skeleton className="h-3.5 w-48" />
        <Skeleton className="h-3 w-64" />
      </div>
      <Skeleton className="h-3.5 w-16 shrink-0" />
    </div>
  );
}

function RailStageSkeleton({ isLast }: { isLast?: boolean }) {
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <Skeleton className="size-[17px] shrink-0 rounded-full" />
        {!isLast && <span className="my-1 min-h-4 w-px flex-1 bg-border" />}
      </div>
      <div className={isLast ? "min-w-0 flex-1" : "min-w-0 flex-1 pb-4"}>
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="mt-1.5 h-3 w-40" />
      </div>
    </div>
  );
}

export default function Loading() {
  return (
    <div className="container mx-auto max-w-4xl space-y-6">
      <Skeleton className="h-5 w-40" />

      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-[18px] w-64" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <Skeleton className="h-3.5 w-56" />
        </div>
        <Skeleton className="h-8 w-36 shrink-0 rounded-md" />
      </div>

      <section className="rounded-lg border p-4">
        <Skeleton className="h-3 w-20" />
        <div className="mt-3">
          <MediaRowSkeleton />
          <MediaRowSkeleton />
        </div>
      </section>

      <section className="rounded-lg border p-4">
        <Skeleton className="h-3 w-20" />
        <div className="mt-4 flex flex-col">
          <RailStageSkeleton />
          <RailStageSkeleton />
          <RailStageSkeleton isLast />
        </div>
      </section>

      <section>
        <Skeleton className="h-3 w-16" />
        <div className="mt-3 space-y-3">
          {Array.from({ length: 3 }, (_, i) => `activity-${i}`).map((key) => (
            <div
              key={key}
              className="flex items-baseline gap-3 border-l py-1.5 pl-4"
            >
              <Skeleton className="h-3 w-44" />
              <Skeleton className="h-3.5 w-56" />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
