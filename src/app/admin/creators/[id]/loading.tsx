import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

function FieldSkeleton({ labelWidth }: { labelWidth: string }) {
  return (
    <div className="space-y-1.5">
      <Skeleton className={cn("h-3.5", labelWidth)} />
      <Skeleton className="h-9 w-full" />
    </div>
  );
}

function OverviewSection({
  titleWidth,
  descLines,
  children,
}: {
  titleWidth: string;
  descLines: 1 | 2;
  children: React.ReactNode;
}) {
  return (
    <section className="@container">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-4 @2xl:grid-cols-[260px_minmax(0,1fr)]">
        <div className="space-y-1.5">
          <Skeleton className={cn("h-3.5", titleWidth)} />
          <Skeleton className="h-3.5 w-full max-w-56" />
          {descLines === 2 && <Skeleton className="h-3.5 w-2/3 max-w-40" />}
        </div>
        <div className="space-y-4">{children}</div>
      </div>
    </section>
  );
}

function ChannelRowSkeleton() {
  return (
    <div className="grid grid-cols-[200px_1fr_140px_40px] items-center gap-3 border-b px-3 py-2 last:border-b-0">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="ml-auto h-9 w-full" />
      <Skeleton className="size-8 justify-self-center rounded-md" />
    </div>
  );
}

function StripeStageSkeleton() {
  return (
    <div className="flex items-center gap-2.5 border-b border-border/60 px-4 py-2.5 last:border-b-0">
      <Skeleton className="size-4 shrink-0 rounded-full" />
      <Skeleton className="h-3.5 w-40" />
    </div>
  );
}

export default function Loading() {
  return (
    <div className="container mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-[18px] w-48" />
          <Skeleton className="h-3.5 w-64" />
        </div>
      </div>

      <div className="border-b border-border/60">
        <div className="flex gap-1 -mb-px">
          <Skeleton className="h-9 w-20 rounded-md" />
          <Skeleton className="h-9 w-20 rounded-md" />
          <Skeleton className="h-9 w-24 rounded-md" />
          <Skeleton className="h-9 w-28 rounded-md" />
        </div>
      </div>

      <div className="space-y-8 pt-2">
        <OverviewSection titleWidth="w-16" descLines={1}>
          <FieldSkeleton labelWidth="w-10" />
        </OverviewSection>

        <div className="h-px w-full bg-border" />

        <OverviewSection titleWidth="w-32" descLines={2}>
          <div className="overflow-hidden rounded-md border">
            <div className="grid grid-cols-[200px_1fr_140px_40px] gap-3 border-b px-3 py-2">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-3 w-14" />
              <Skeleton className="ml-auto h-3 w-16" />
              <span />
            </div>
            <ChannelRowSkeleton />
            <ChannelRowSkeleton />
            <div className="flex items-center justify-center px-3 py-2">
              <Skeleton className="h-3 w-20" />
            </div>
          </div>
        </OverviewSection>

        <div className="h-px w-full bg-border" />

        <OverviewSection titleWidth="w-24" descLines={2}>
          <div className="max-w-sm space-y-1.5">
            <Skeleton className="h-3.5 w-10" />
            <Skeleton className="h-9 w-full" />
          </div>
          <Skeleton className="h-3.5 w-72" />
        </OverviewSection>

        <div className="h-px w-full bg-border" />

        <OverviewSection titleWidth="w-28" descLines={1}>
          <div className="overflow-hidden rounded-lg border bg-card/50">
            <div className="flex items-center justify-between gap-4 border-b border-border/60 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <Skeleton className="size-2 rounded-full" />
                <Skeleton className="h-3.5 w-28" />
              </div>
              <Skeleton className="h-3.5 w-32" />
            </div>
            <StripeStageSkeleton />
            <StripeStageSkeleton />
            <StripeStageSkeleton />
            <StripeStageSkeleton />
          </div>
        </OverviewSection>
      </div>
    </div>
  );
}
