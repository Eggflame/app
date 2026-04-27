import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="container mx-auto space-y-10">
      <header className="flex items-end justify-between gap-4 pb-1">
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-40" />
          <Skeleton className="h-6 w-56" />
        </div>
        <Skeleton className="h-3.5 w-36" />
      </header>

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-x-12">
        {Array.from({ length: 2 }).map((_, i) => (
          <section key={i} className="space-y-3">
            <Skeleton className="h-3 w-24" />
            <ul className="divide-y rounded-lg border">
              {Array.from({ length: 4 }).map((_, j) => (
                <li key={j} className="flex items-center gap-4 px-4 py-3.5">
                  <Skeleton className="size-9 rounded-lg" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-44" />
                    <Skeleton className="h-3 w-56" />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
