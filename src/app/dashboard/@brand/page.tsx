import { ActiveCampaignsCard } from "@/features/brands/components/dashboard/active-campaigns-card";
import { BrandStatsRow } from "@/features/brands/components/dashboard/brand-stats-row";
import { DeliverableOverviewCard } from "@/features/brands/components/dashboard/deliverable-overview-card";
import { PendingApprovalView } from "@/features/brands/components/dashboard/pending-approval-view";
import { RecentInvoicesCard } from "@/features/brands/components/dashboard/recent-invoices-card";
import { RejectedView } from "@/features/brands/components/dashboard/rejected-view";
import {
  getBrandDashboardStats,
  getCampaignsWithDeliverableStats,
  getUpcomingDeliverablesByBrandId,
} from "@/features/campaigns/db";
import { enrichInvoices, getInvoicesByBrandId } from "@/features/invoices/db";
import { requireBrand } from "@/lib/auth-helpers";

async function DashboardPage() {
  const auth = await requireBrand();

  const org = auth.organization;

  if (!org) {
    return <PendingApprovalView />;
  }
  if (org.approvalStatus === "pending") {
    return <PendingApprovalView />;
  }
  if (org.approvalStatus === "rejected") {
    return <RejectedView />;
  }

  const orgId = org.id;

  const [campaigns, rawInvoices, upcomingDeliverables, stats] =
    await Promise.all([
      getCampaignsWithDeliverableStats(orgId),
      getInvoicesByBrandId(orgId),
      getUpcomingDeliverablesByBrandId(orgId),
      getBrandDashboardStats(orgId),
    ]);

  // Cast needed: getInvoicesByBrandId omits creator.stripeAccountId which
  // enrichInvoices' type expects but never reads.
  const enrichedInvoices = await enrichInvoices(
    rawInvoices as Parameters<typeof enrichInvoices>[0],
  );

  const totalSpend = enrichedInvoices.reduce(
    (sum, inv) => sum + inv.amountPaid,
    0,
  );

  const pendingInvoices = enrichedInvoices.filter(
    (inv) => inv.status === "open",
  ).length;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Dashboard</h1>

      <BrandStatsRow
        stats={{
          activeCampaigns: stats.activeCampaigns,
          totalSpend,
          deliverablesCompleted: stats.deliverablesCompleted,
          pendingInvoices,
        }}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <ActiveCampaignsCard campaigns={campaigns} />
        <RecentInvoicesCard invoices={enrichedInvoices.slice(0, 5)} />
      </div>

      <DeliverableOverviewCard deliverables={upcomingDeliverables} />
    </div>
  );
}

export default DashboardPage;
