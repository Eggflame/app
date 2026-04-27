import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="container mx-auto space-y-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-2">
        <div className="space-y-1">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-72" />
        </div>
      </div>

      {Array.from({ length: 2 }).map((_, i) => (
        <section
          key={i}
          className="grid gap-x-12 gap-y-4 md:grid-cols-[260px_1fr]"
        >
          <div className="space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3.5 w-48" />
          </div>
          <div className="rounded-lg border divide-y">
            {Array.from({ length: 3 }).map((_, j) => (
              <div key={j} className="flex items-center gap-3 px-4 py-3">
                <Skeleton className="h-9 w-9 rounded-lg" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-40" />
                  <Skeleton className="h-3 w-56" />
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
