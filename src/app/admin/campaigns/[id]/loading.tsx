import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="container mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-[18px] w-56" />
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
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t bg-muted/20 px-4 py-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-3.5 w-56" />
          </div>
          <Skeleton className="h-8 w-32 shrink-0 rounded-md" />
        </div>
      </div>

      <section>
        <div className="mb-2 flex items-center gap-1.5">
          <Skeleton className="h-8 w-14 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-20 rounded-md" />
          <Skeleton className="h-8 w-20 rounded-md" />
        </div>
        <div className="overflow-hidden rounded-lg border">
          <div className="flex items-center gap-3 border-b px-4 py-2">
            <Skeleton className="h-3 w-0 min-w-0 flex-[2]" />
            <Skeleton className="h-3 w-0 min-w-0 flex-[1.5]" />
            <Skeleton className="h-3 w-28 shrink-0" />
            <Skeleton className="h-3 w-40 shrink-0" />
            <Skeleton className="h-3 w-8 shrink-0" />
          </div>
          <div className="divide-y">
            {Array.from({ length: 4 }, (_, i) => `row-${i}`).map((key) => (
              <div key={key} className="flex items-center gap-3 px-4 py-3">
                <div className="w-0 min-w-0 flex-[2] space-y-1.5">
                  <Skeleton className="h-3.5 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
                <Skeleton className="h-3.5 w-0 min-w-0 flex-[1.5]" />
                <div className="flex w-28 shrink-0 justify-end">
                  <Skeleton className="h-3.5 w-16" />
                </div>
                <div className="flex w-40 shrink-0 justify-end">
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="size-8 shrink-0 rounded-md" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <Skeleton className="h-3 w-12" />
          <Skeleton className="h-32 w-full rounded-lg" />
        </div>
        <div className="space-y-3">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-32 w-full rounded-lg" />
        </div>
      </div>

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
