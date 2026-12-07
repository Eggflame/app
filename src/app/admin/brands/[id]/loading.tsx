import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

function FieldSkeleton({
  labelWidth,
  className,
}: {
  labelWidth: string;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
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

        <OverviewSection titleWidth="w-28" descLines={2}>
          <div className="flex items-center justify-between gap-4 rounded-lg border bg-card/50 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-2 rounded-full" />
              <Skeleton className="h-3.5 w-24" />
            </div>
            <Skeleton className="h-3.5 w-32" />
          </div>
        </OverviewSection>

        <div className="h-px w-full bg-border" />

        <OverviewSection titleWidth="w-28" descLines={2}>
          <FieldSkeleton labelWidth="w-24" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FieldSkeleton labelWidth="w-28" />
            <FieldSkeleton labelWidth="w-32" />
            <FieldSkeleton labelWidth="w-10" />
            <FieldSkeleton labelWidth="w-32" />
            <FieldSkeleton labelWidth="w-20" />
            <FieldSkeleton labelWidth="w-16" />
          </div>
        </OverviewSection>

        <div className="h-px w-full bg-border" />

        <OverviewSection titleWidth="w-28" descLines={2}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FieldSkeleton labelWidth="w-14" />
            <FieldSkeleton labelWidth="w-24" />
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-3 w-40" />
            </div>
            <FieldSkeleton labelWidth="w-32" />
          </div>
          <div className="flex items-center justify-between rounded-lg border p-4">
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-40" />
              <Skeleton className="h-3.5 w-56" />
            </div>
            <Skeleton className="h-[18px] w-8 rounded-full" />
          </div>
        </OverviewSection>
      </div>
    </div>
  );
}
