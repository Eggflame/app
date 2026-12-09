// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { DataTableSkeleton } from "@/components/data-table/data-table-skeleton";
import {
  ActivitySkeleton,
  ControlSkeleton,
  EntityHeaderSkeleton,
  LoadingPage,
  RailStagesSkeleton,
} from "@/components/shared/skeletons";
import { TabsSkeleton } from "@/components/shared/tabs-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingPage className="container mx-auto space-y-6 pb-6">
      <EntityHeaderSkeleton status action="w-8" />
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_19rem] xl:items-start">
        <aside className="order-first space-y-6 rounded-lg border bg-card p-4 xl:order-last">
          <RailStagesSkeleton stages={4} />
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-36 w-full" />
        </aside>
        <div className="min-w-0 space-y-8">
          <TabsSkeleton
            tabs={{
              deliverables: {
                label: (
                  <>
                    Deliverables
                    <Skeleton className="h-4 w-5" />
                  </>
                ),
                panel: (
                  <div className="space-y-6 pb-4">
                    <section className="space-y-2">
                      <h2 className="caps text-muted-foreground">
                        Target go-live date
                      </h2>
                      <ControlSkeleton className="w-48" />
                    </section>
                    <section className="space-y-2">
                      <h2 className="caps text-muted-foreground">Brief</h2>
                      <Skeleton className="h-13.5 w-full sm:h-12.5" />
                    </section>
                    <DataTableSkeleton
                      toolbar={false}
                      rows={6}
                      columns={[
                        { label: "Creator", minSize: 170, twoLines: true },
                        { label: "Deadline", size: 116, hideOnMobile: true },
                        { label: "Link", size: 104, hideOnMobile: true },
                        {
                          label: "Amount",
                          size: 116,
                          mobileSize: 112,
                          right: true,
                        },
                        {
                          label: "Status",
                          size: 116,
                          mobileSize: 108,
                          right: true,
                        },
                      ]}
                    />
                  </div>
                ),
              },
              payouts: {
                label: "Payouts",
                panel: (
                  <DataTableSkeleton
                    toolbar={false}
                    rows={6}
                    columns={[
                      { label: "Creator", minSize: 200, twoLines: true },
                      {
                        label: "Amount",
                        size: 140,
                        mobileSize: 112,
                        right: true,
                      },
                      {
                        label: "Status",
                        size: 200,
                        right: true,
                        hideOnMobile: true,
                      },
                      { size: 48 },
                    ]}
                  />
                ),
              },
            }}
          />
          <section className="space-y-2">
            <h2 className="caps text-muted-foreground">Internal notes</h2>
            <Skeleton className="h-13.5 w-full sm:h-12.5" />
          </section>
          <ActivitySkeleton rows={5} />
        </div>
      </div>
    </LoadingPage>
  );
}
