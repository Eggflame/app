import { Skeleton } from "@/components/ui/skeleton";

function Card({ children }: { children: React.ReactNode }) {
  return <section className="rounded-lg border p-4">{children}</section>;
}

export default function Loading() {
  return (
    <div className="container mx-auto max-w-4xl space-y-6">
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

      <div className="grid items-start gap-4 md:grid-cols-2">
        <Card>
          <Skeleton className="h-3 w-16" />
          <div className="mt-3 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-3.5 w-24" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
            <Skeleton className="h-3 w-40" />
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3 w-20" />
          </div>
          <div className="mt-3 space-y-2">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-2/3" />
          </div>
        </Card>

        <Card>
          <Skeleton className="h-3 w-24" />
          <div className="mt-3 space-y-2">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-1/2" />
          </div>
        </Card>
      </div>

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
