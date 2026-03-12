import { redirect } from "next/navigation";
import { PendingApprovalView } from "@/features/brands/components/dashboard/pending-approval-view";
import { RejectedView } from "@/features/brands/components/dashboard/rejected-view";
import { requireAuth } from "@/lib/auth/helpers";

async function DashboardPage() {
  const auth = await requireAuth();

  if (!auth.session || !auth.organization) {
    redirect("/login");
  }

  if (!auth.organization.onboardingComplete) {
    redirect("/onboarding");
  }

  // Approval gating for brands
  if (auth.organization.type === "brand") {
    if (auth.organization.approvalStatus === "pending") {
      return <PendingApprovalView />;
    }
    if (auth.organization.approvalStatus === "rejected") {
      return <RejectedView />;
    }
  }

  return <div>{auth.organization.type} Page</div>;
}

export default DashboardPage;
