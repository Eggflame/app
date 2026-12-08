import { DataTableSkeleton } from "@/components/data-table/data-table-skeleton";
import { Heading } from "@/components/shared/navigation/heading";
import { LoadingPage } from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <LoadingPage className="container mx-auto space-y-6">
      <Heading
        title="Payouts"
        description="Manage creator payouts and release transfers."
      />
      <DataTableSkeleton
        columns={[
          { size: 32, hideOnMobile: true },
          { label: "Creator", minSize: 240, twoLines: true },
          { label: "Status", size: 250, hideOnMobile: true },
          { label: "Amount", size: 140, mobileSize: 136, right: true },
          { size: 56, hideOnMobile: true },
        ]}
        filters={["w-24"]}
      />
    </LoadingPage>
  );
}
