import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="container mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <Skeleton className="h-3.5 w-80" />
        </div>
        <Skeleton className="size-8 shrink-0 rounded-md" />
      </div>

      <div className="rounded-lg border">
        <div className="grid divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {Array.from({ length: 3 }, (_, i) => `money-${i}`).map((key) => (
            <div key={key} className="space-y-1.5 px-4 py-3">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))}
        </div>
        <div className="border-t px-4 py-3">
          <Skeleton className="h-2 w-full rounded-full" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border px-4 py-3.5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-3.5 w-72" />
        </div>
        <Skeleton className="h-9 w-32 shrink-0" />
      </div>

      <section>
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-28" />
        </div>
        <div className="mt-3 overflow-hidden rounded-lg border">
          <div className="border-b px-4 py-2">
            <Skeleton className="h-3 w-full max-w-md" />
          </div>
          <div className="divide-y">
            {Array.from({ length: 4 }, (_, i) => `row-${i}`).map((key) => (
              <div key={key} className="flex items-center gap-3 px-4 py-3">
                <Skeleton className="size-4 shrink-0 rounded" />
                <div className="w-40 shrink-0 space-y-1.5">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <Skeleton className="h-4 min-w-0 flex-1" />
                <Skeleton className="h-2 w-56 shrink-0 rounded-full" />
                <Skeleton className="h-4 w-16 shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section>
        <Skeleton className="h-3 w-16" />
        <div className="mt-3 space-y-3">
          {Array.from({ length: 4 }, (_, i) => `activity-${i}`).map((key) => (
            <div
              key={key}
              className="flex items-baseline gap-3 border-l py-1.5 pl-4"
            >
              <Skeleton className="h-3 w-44" />
              <Skeleton className="h-3.5 w-64" />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
