import { DataTableSkeleton } from "@/components/data-table/data-table-skeleton";
import { Heading } from "@/components/shared/navigation/heading";
import { LoadingPage } from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <LoadingPage className="container mx-auto space-y-6">
      <Heading title="Creators" description="Manage your creators and users." />
      <DataTableSkeleton
        columns={[
          { label: "Creator", minSize: 220 },
          { label: "Stage", size: 140, mobileSize: 108 },
          { label: "Channels", size: 128, hideOnMobile: true },
          { label: "Region", size: 120, hideOnMobile: true },
          { label: "Campaigns", size: 120, hideOnMobile: true },
          { label: "Created", size: 130, hideOnMobile: true },
          { size: 56, hideOnMobile: true },
        ]}
        filters={["w-24"]}
        action="w-28"
      />
    </LoadingPage>
  );
}
