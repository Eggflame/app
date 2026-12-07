import { DataTableSkeleton } from "@/components/data-table/data-table-skeleton";
import { Heading } from "@/components/shared/navigation/heading";
import { LoadingPage } from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <LoadingPage className="container mx-auto space-y-6">
      <Heading
        title="Campaigns"
        description="Manage marketing campaigns across creators and brands."
      />
      <DataTableSkeleton
        columns={[
          { label: "Campaign", minSize: 220, twoLines: true },
          { label: "Status", size: 124, mobileSize: 108 },
          { label: "Next up", size: 190, hideOnMobile: true },
          { label: "Creators", size: 170, hideOnMobile: true },
          { label: "Last activity", size: 124, hideOnMobile: true },
          { label: "Total", size: 136, mobileSize: 104, right: true },
          { size: 56, hideOnMobile: true },
        ]}
        filters={["w-24", "w-28"]}
        action="w-9 sm:w-32"
      />
    </LoadingPage>
  );
}
