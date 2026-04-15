import {
  getCreatorCampaignsWithPayouts,
  getCreatorDashboardStats,
} from "@/features/campaigns/db";
import {
  CampaignList,
  type CampaignWithPayout,
} from "@/features/creators/components/dashboard/campaign-list";
import { CreatorStatsRow } from "@/features/creators/components/dashboard/creator-stats-row";
import { PayoutSummaryCard } from "@/features/creators/components/dashboard/payout-summary-card";
import {
  getCreatorPayoutSummary,
  getPayoutsByCreatorId,
  toEnrichedPayouts,
} from "@/features/payouts/db";
import { requireCreator } from "@/lib/auth-helpers";
import { logger } from "@/lib/logger";

async function DashboardPage() {
  const { organization } = await requireCreator();
  const orgId = organization.id;

  const [payoutSummary, campaignsRaw, payoutsRaw, stats] = await Promise.all([
    getCreatorPayoutSummary(orgId).catch((err) => {
      logger.error({ err }, "Failed to fetch payout summary");
      return { totalEarned: 0, pendingAmount: 0, recentPayouts: [] };
    }),
    getCreatorCampaignsWithPayouts(orgId),
    getPayoutsByCreatorId(orgId),
    getCreatorDashboardStats(orgId),
  ]);

  let enrichedPayouts: ReturnType<typeof toEnrichedPayouts> = [];
  try {
    enrichedPayouts = toEnrichedPayouts(payoutsRaw);
  } catch (err) {
    logger.error({ err }, "Failed to enrich payouts");
  }

  // Map payouts to campaigns
  const payoutByCampaignId = new Map(
    enrichedPayouts.map((p) => [p.campaign.id, p]),
  );

  const campaigns: CampaignWithPayout[] = campaignsRaw.map((c) => {
    const payout = payoutByCampaignId.get(c.id);
    const lineItemAmount = c.lineItems.reduce((sum, li) => sum + li.amount, 0);

    return {
      id: c.id,
      name: c.name,
      status: c.status,
      createdAt: c.createdAt,
      brand: c.brand,
      payout: payout
        ? {
            amountEur: lineItemAmount,
            status: payout.transfer ? "completed" : "pending",
            settledAmount: payout.transfer?.amount ?? null,
            settledCurrency: payout.transfer?.currency ?? null,
          }
        : null,
    };
  });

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

      <CampaignList campaigns={campaigns} />
    </div>
  );
}

export default DashboardPage;
