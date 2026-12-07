import { DataTableSkeleton } from "@/components/data-table/data-table-skeleton";
import { Heading } from "@/components/shared/navigation/heading";
import { LoadingPage } from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <LoadingPage className="container mx-auto space-y-6">
      <Heading title="Invoices" description="Manage invoices sent to brands." />
      <DataTableSkeleton
        columns={[
          { label: "Campaign", minSize: 240, twoLines: true },
          { label: "Status", size: 140, mobileSize: 120 },
          { label: "Due", size: 130, hideOnMobile: true },
          { label: "Amount", size: 140, mobileSize: 112, right: true },
        ]}
        filters={["w-24"]}
      />
    </LoadingPage>
  );
}
