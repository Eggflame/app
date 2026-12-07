import { Skeleton } from "@/components/ui/skeleton";

function DetailRowsCard({ rows }: { rows: number }) {
  return (
    <div className="divide-y divide-border/60 rounded-lg border bg-card/50">
      {Array.from({ length: rows }, (_, i) => `row-${i}`).map((key) => (
        <div
          key={key}
          className="flex items-center justify-between gap-4 px-4 py-3"
        >
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-3.5 w-24" />
        </div>
      ))}
    </div>
  );
}

function LinkCard() {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border bg-card/50 px-4 py-3">
      <div className="flex items-center gap-3">
        <Skeleton className="size-4 shrink-0 rounded-full" />
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-3 w-40" />
        </div>
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <Skeleton className="h-3.5 w-20" />
    </div>
  );
}

function SingleLineCard() {
  return (
    <div className="rounded-lg border bg-card/50 px-4 py-3">
      <Skeleton className="h-3.5 w-40" />
    </div>
  );
}

function DetailSection({
  rows,
  content,
}: {
  rows?: number;
  content?: React.ReactNode;
}) {
  return (
    <section className="@container">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-4 @2xl:grid-cols-[260px_minmax(0,1fr)]">
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-3.5 w-52" />
        </div>
        {content ?? <DetailRowsCard rows={rows ?? 0} />}
      </div>
    </section>
  );
}

export default function Loading() {
  return (
    <div className="container mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-[18px] w-48" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <Skeleton className="h-3.5 w-64" />
        </div>
      </div>

      <div className="space-y-8">
        <DetailSection rows={2} />

        <section className="@container">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-4 @2xl:grid-cols-[260px_minmax(0,1fr)]">
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-3.5 w-56" />
            </div>
            <LinkCard />
          </div>
        </section>

        <DetailSection content={<SingleLineCard />} />
        <DetailSection content={<SingleLineCard />} />
      </div>
    </div>
  );
}
