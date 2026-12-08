// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { DashboardSection } from "@/components/shared/admin/dashboard/dashboard-section";
import { LoadingPage, TextSkeleton } from "@/components/shared/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

function Rows({ rows, icon }: { rows: number; icon?: boolean }) {
  return (
    <ul className="flex-1 divide-y rounded-lg border">
      {[...Array(rows).keys()].map((row) => (
        <li key={row} className="flex items-center gap-4 px-4 py-3">
          {icon && <Skeleton className="size-9 shrink-0 rounded-lg" />}
          <div className="flex-1">
            <TextSkeleton className="text-sm leading-tight" width="w-44" />
            <TextSkeleton className="mt-0.5 text-xs" width="w-28" />
          </div>
          {!icon && <Skeleton className="h-5 w-16 rounded-full" />}
        </li>
      ))}
    </ul>
  );
}

export default function Loading() {
  const action = <TextSkeleton className="text-small" width="w-24" />;

  return (
    <LoadingPage className="container mx-auto space-y-6">
      <div className="flex flex-col gap-4 pb-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <TextSkeleton className="page-title" width="w-64" />
          <TextSkeleton width="w-48" />
        </div>
        <TextSkeleton className="text-base sm:text-small" width="w-36" />
      </div>
      <DashboardSection title="Your queue">
        <Rows rows={2} icon />
      </DashboardSection>
      <div className="grid gap-6 lg:grid-cols-2">
        <DashboardSection
          title="Balance"
          action={action}
          className="flex flex-col"
        >
          <Skeleton className="h-64 w-full rounded-lg" />
        </DashboardSection>
        <DashboardSection
          title="Open campaigns"
          action={action}
          className="flex flex-col"
        >
          <Rows rows={3} />
        </DashboardSection>
      </div>
    </LoadingPage>
  );
}
