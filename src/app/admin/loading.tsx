import { Skeleton } from "@/components/ui/skeleton";

function QueueRowSkeleton() {
  return (
    <li className="flex items-center gap-4 px-4 py-3">
      <Skeleton className="size-9 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Skeleton className="h-3.5 w-44" />
        <Skeleton className="h-3 w-56" />
      </div>
      <Skeleton className="size-4 shrink-0" />
    </li>
  );
}

function CampaignRowSkeleton() {
  return (
    <li className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        <Skeleton className="h-3.5 w-32" />
        <Skeleton className="h-3 w-24" />
      </div>
      <div className="flex shrink-0 items-center gap-4">
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="hidden h-3 w-16 sm:block" />
      </div>
    </li>
  );
}

function NotificationRowSkeleton() {
  return (
    <li className="flex gap-3 px-4 py-3">
      <Skeleton className="mt-2 size-2 shrink-0 rounded-full" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Skeleton className="h-3.5 w-40" />
        <Skeleton className="h-3 w-56" />
      </div>
    </li>
  );
}

function SectionHeader({
  titleWidth,
  withAction,
}: {
  titleWidth: string;
  withAction?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between">
      <Skeleton className={`h-3 ${titleWidth}`} />
      {withAction && <Skeleton className="h-3 w-16" />}
    </div>
  );
}

export default function Loading() {
  return (
    <div className="container mx-auto space-y-6">
      <div className="flex flex-col gap-4 pb-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-3.5 w-56" />
        </div>
      </div>

      <section className="space-y-3">
        <SectionHeader titleWidth="w-24" />
        <ul className="divide-y rounded-lg border">
          <QueueRowSkeleton />
          <QueueRowSkeleton />
        </ul>
      </section>

      <div className="flex flex-col gap-6 md:flex-row md:items-stretch">
        <section className="flex-1 space-y-3">
          <SectionHeader titleWidth="w-32" withAction />
          <ul className="divide-y rounded-lg border">
            <CampaignRowSkeleton />
            <CampaignRowSkeleton />
            <CampaignRowSkeleton />
          </ul>
        </section>
        <section className="flex-1 space-y-3">
          <SectionHeader titleWidth="w-28" withAction />
          <ul className="divide-y rounded-lg border">
            <NotificationRowSkeleton />
            <NotificationRowSkeleton />
            <NotificationRowSkeleton />
          </ul>
        </section>
      </div>
    </div>
  );
}
