import { PendingApprovalView } from "@/features/brands/components/dashboard/pending-approval-view";
import { RejectedView } from "@/features/brands/components/dashboard/rejected-view";
import { requireBrand } from "@/lib/auth-helpers";

async function DashboardPage() {
  const auth = await requireBrand();

  if (auth.organization?.approvalStatus === "pending") {
    return <PendingApprovalView />;
  }
  if (auth.organization?.approvalStatus === "rejected") {
    return <RejectedView />;
  }

  return <>Brand Page</>;
}

export default DashboardPage;
