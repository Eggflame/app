import { DataTableSkeleton } from "@/components/data-table/data-table-skeleton";
import { Heading } from "@/components/shared/navigation/heading";
import { LoadingPage } from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <LoadingPage className="container mx-auto space-y-6">
      <Heading
        title="Members"
        description="The people who can sign in to the Eggflame admin."
      />
      <DataTableSkeleton
        columns={[
          { label: "Member", twoLines: true },
          { label: "Status", size: 112 },
          { label: "Joined", size: 130, hideOnMobile: true },
          { size: 56 },
        ]}
        rows={2}
        action="w-32"
      />
    </LoadingPage>
  );
}
