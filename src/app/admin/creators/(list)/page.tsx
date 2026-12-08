// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { Heading } from "@/components/shared/navigation/heading";
import { deriveDeleteBlocker } from "@/features/admins/db";
import { CreatorsDataTable } from "@/features/creators/components/admin/creators-data-table";
import { getCreatorsForAdminTable } from "@/features/creators/db";
import { deriveCreatorStage } from "@/features/creators/stage";
import { requireAdmin } from "@/lib/auth-helpers";

export const metadata: Metadata = { title: "Creators" };

const PLATFORM_ORDER: Record<string, number> = {
  youtube: 0,
  instagram: 1,
  tiktok: 2,
  twitter: 3,
  linkedin: 4,
  substack: 5,
  other: 6,
};

export default async function CreatorsPage() {
  await requireAdmin();

  const creators = await getCreatorsForAdminTable();

  const rows = creators.map((creator) => {
    const platforms = Array.from(
      new Set(creator.channels.map((c) => c.platform)),
    ).toSorted((a, b) => (PLATFORM_ORDER[a] ?? 99) - (PLATFORM_ORDER[b] ?? 99));
    const activeOrCompletedCampaignIds = new Set(
      creator.campaignLineItems
        .filter((li) => ["active", "completed"].includes(li.campaign.status))
        .map((li) => li.campaignId),
    );
    return {
      id: creator.organization.id,
      name: creator.organization.name,
      createdAt: creator.organization.createdAt,
      currency: creator.currency,
      taxCountry: creator.taxCountry,
      channels: platforms,
      stage: deriveCreatorStage({
        hasPassword: creator.organization.members.some(
          (m) => m.user.accounts.length > 0,
        ),
        hasStripeAccount: !!creator.stripeAccountId,
        stripeVerified: creator.stripeVerified,
      }),
      payoutMode: creator.payoutMode,
      activeCampaignCount: new Set(
        creator.campaignLineItems
          .filter(
            (li) =>
              li.campaign.status === "active" && li.campaign.archivedAt == null,
          )
          .map((li) => li.campaignId),
      ).size,
      deleteBlocker: deriveDeleteBlocker("creator", {
        activeOrCompletedCampaigns: activeOrCompletedCampaignIds.size,
        documents: creator.campaignLineItems.reduce(
          (sum, li) => sum + li._count.payouts,
          0,
        ),
      }),
    };
  });

  return (
    <div className="container mx-auto space-y-6">
      <Heading title="Creators" description="Manage your creators and users." />
      <CreatorsDataTable data={rows} />
    </div>
  );
}
