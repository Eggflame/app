import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="container mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-[18px] w-48" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <Skeleton className="h-3.5 w-64" />
        </div>
      </div>

      <div className="space-y-8">
        <section className="@container">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-4 @2xl:grid-cols-[260px_minmax(0,1fr)]">
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-3.5 w-40" />
            </div>
            <div className="space-y-4">
              <div className="divide-y divide-border/60 rounded-lg border bg-card/50">
                {Array.from({ length: 3 }, (_, i) => `dl-${i}`).map((key) => (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-4 px-4 py-3"
                  >
                    <Skeleton className="h-3.5 w-20" />
                    <Skeleton className="h-3.5 w-28" />
                  </div>
                ))}
              </div>

              <div className="overflow-hidden rounded-lg border bg-card/50">
                <div className="divide-y divide-border/60">
                  {Array.from({ length: 2 }, (_, i) => `li-${i}`).map((key) => (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-4 px-4 py-2.5"
                    >
                      <div className="flex flex-col gap-1.5">
                        <Skeleton className="h-3.5 w-32" />
                        <Skeleton className="h-3 w-44" />
                      </div>
                      <Skeleton className="h-3.5 w-16" />
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                    <Skeleton className="h-3.5 w-24" />
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-4 border-t px-4 py-2.5">
                  <Skeleton className="h-3.5 w-16" />
                  <Skeleton className="h-3.5 w-20" />
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="@container">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-4 @2xl:grid-cols-[260px_minmax(0,1fr)]">
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-3.5 w-48" />
            </div>
            <div className="divide-y divide-border/60 rounded-lg border bg-card/50">
              {Array.from({ length: 3 }, (_, i) => `payout-${i}`).map((key) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-4 px-4 py-3"
                >
                  <Skeleton className="h-3.5 w-32" />
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-3.5 w-16" />
                    <Skeleton className="h-3.5 w-14" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      <div className="mt-8 flex items-center justify-between gap-4 border-t py-3">
        <Skeleton className="h-3 w-32" />
        <div className="flex items-center gap-1">
          <Skeleton className="h-8 w-32 rounded-md" />
          <Skeleton className="size-8 shrink-0 rounded-md" />
        </div>
      </div>
    </div>
  );
}
