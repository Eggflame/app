import {
  getCampaignsByOrganization,
  getCreatorDashboardStats,
} from "@/features/campaigns/db";
import { ActiveCampaignsCard } from "@/features/creators/components/dashboard/active-campaigns-card";
import { CreatorStatsRow } from "@/features/creators/components/dashboard/creator-stats-row";
import { PayoutSummaryCard } from "@/features/creators/components/dashboard/payout-summary-card";
import { getCreatorPayoutSummary } from "@/features/payouts/db";
import { requireCreator } from "@/lib/auth-helpers";
import { logger } from "@/lib/logger";

async function DashboardPage() {
  const { organization } = await requireCreator();
  const orgId = organization!.id;

  const [payoutSummary, campaigns, stats] = await Promise.all([
    getCreatorPayoutSummary(orgId).catch((err) => {
      logger.error({ err }, "Failed to fetch payout summary");
      return { totalEarned: 0, pendingAmount: 0, recentPayouts: [] };
    }),
    getCampaignsByOrganization(orgId, {
      expand: ["brand"],
      organizationType: "creator",
    }),
    getCreatorDashboardStats(orgId),
  ]);

  const activeCampaigns = campaigns.filter((c) => c.status === "active");

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>

      <CreatorStatsRow
        stats={{
          totalEarned: payoutSummary.totalEarned,
          pendingPayouts: payoutSummary.pendingAmount,
          activeCampaigns: stats.activeCampaigns,
        }}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <PayoutSummaryCard
          totalEarned={payoutSummary.totalEarned}
          pendingAmount={payoutSummary.pendingAmount}
          recentPayouts={payoutSummary.recentPayouts}
        />
      </div>

      <ActiveCampaignsCard campaigns={activeCampaigns} />
    </div>
  );
}

export default DashboardPage;
