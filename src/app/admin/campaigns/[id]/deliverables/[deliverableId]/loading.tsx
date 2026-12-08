// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import {
  ActivitySkeleton,
  ControlSkeleton,
  EntityHeaderSkeleton,
  LoadingPage,
  RailStagesSkeleton,
  TextSkeleton,
} from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <LoadingPage className="container mx-auto space-y-6">
      <EntityHeaderSkeleton status />
      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
        <div className="contents lg:block lg:min-w-0 lg:space-y-8">
          <div className="order-2 space-y-6 pb-6">
            <section className="space-y-2">
              <h2 className="caps text-muted-foreground">Deadline</h2>
              <ControlSkeleton className="w-48" />
            </section>
            <section className="space-y-2">
              <h2 className="caps text-muted-foreground">Brief</h2>
              <ControlSkeleton className="h-13.5" />
            </section>
          </div>
          <section className="order-3">
            <h2 className="caps text-muted-foreground">Distribution</h2>
            <div className="mt-3 max-w-[35rem] space-y-5">
              <ControlSkeleton className="h-17" />
              <ControlSkeleton className="h-23" />
            </div>
          </section>
          <div className="order-5">
            <ActivitySkeleton rows={1} />
          </div>
        </div>
        <div className="contents lg:block">
          <div className="order-1 lg:mb-6">
            <TextSkeleton className="stat" width="w-32" />
            <TextSkeleton className="text-small" width="w-52" />
          </div>
          <section className="order-4">
            <h2 className="caps mb-3 text-muted-foreground lg:hidden">
              Payout
            </h2>
            <RailStagesSkeleton stages={3} />
          </section>
        </div>
      </div>
    </LoadingPage>
  );
}
