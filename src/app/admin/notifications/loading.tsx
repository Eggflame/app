// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { DataTableSkeleton } from "@/components/data-table/data-table-skeleton";
import { PageTitle } from "@/components/shared/page-title";
import { LoadingPage, TextSkeleton } from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <LoadingPage className="container mx-auto space-y-6">
      <header>
        <PageTitle>Notifications</PageTitle>
        <TextSkeleton className="mt-0.5 text-sm" width="w-24" />
      </header>
      <DataTableSkeleton
        columns={[
          { size: 32 },
          { size: 24 },
          { label: "Notification", twoLines: true },
          { label: "Received", hideOnMobile: true },
        ]}
        rows={3}
        filters={["w-24"]}
        searchLast
      />
    </LoadingPage>
  );
}
