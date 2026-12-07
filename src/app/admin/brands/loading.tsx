import { DataTableSkeleton } from "@/components/data-table/data-table-skeleton";
import { Heading } from "@/components/shared/navigation/heading";
import { LoadingPage } from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <LoadingPage className="container mx-auto space-y-6">
      <Heading title="Brands" description="Manage your brands and users." />
      <DataTableSkeleton
        columns={[
          { label: "Brand", minSize: 220 },
          { label: "Region", size: 120, hideOnMobile: true },
          { label: "Campaigns", size: 120, mobileSize: 112 },
          { label: "Created", size: 130, hideOnMobile: true },
          { size: 56, hideOnMobile: true },
        ]}
        action="w-28"
      />
    </LoadingPage>
  );
}
