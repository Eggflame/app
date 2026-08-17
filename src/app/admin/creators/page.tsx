import { Heading } from "@/components/shared/navigation/heading";
import { CreatorsDataTable } from "@/features/creators/components/admin/creators-data-table";
import { getCreatorsWithChannelsAndCampaigns } from "@/features/creators/db";
import { requireAdmin } from "@/lib/auth-helpers";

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

  const creators = await getCreatorsWithChannelsAndCampaigns();

  const rows = creators.map((creator) => {
    const platforms = Array.from(
      new Set(creator.channels.map((c) => c.platform)),
    ).toSorted((a, b) => (PLATFORM_ORDER[a] ?? 99) - (PLATFORM_ORDER[b] ?? 99));
    return {
      id: creator.organization.id,
      name: creator.organization.name,
      type: "creator" as const,
      createdAt: creator.organization.createdAt,
      currency: creator.currency,
      taxCountry: creator.taxCountry,
      channels: platforms,
      stripeVerified: creator.stripeVerified,
      payoutMode: creator.payoutMode,
      owedCents: creator.owed?.totalCents ?? 0,
      owedCurrency: creator.owed?.currency ?? creator.currency,
    };
  });

  return (
    <div className="container mx-auto space-y-6">
      <Heading title="Creators" description="Manage your creators and users." />
      <CreatorsDataTable data={rows} />
    </div>
  );
}
