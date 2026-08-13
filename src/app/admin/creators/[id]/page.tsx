import { notFound } from "next/navigation";
import { OrganizationDetailTabs } from "@/features/admins/components/organization-detail-tabs";
import { canDeleteOrganization } from "@/features/admins/db";
import { CampaignsSubDataTable } from "@/features/campaigns/components/admin/campaigns-sub-data-table";
import { CreatorOverviewForm } from "@/features/creators/components/admin/creator-overview-form";
import { getCreatorDetail } from "@/features/creators/db";
import { getCreatorStripeAccount } from "@/features/creators/stripe-account";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function CreatorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const org = await getCreatorDetail(id);

  if (!org?.creator) {
    notFound();
  }

  const creator = org.creator;
  const deletable = await canDeleteOrganization(org.id);

  let stripeStatus = null;
  if (creator.stripeAccountId) {
    try {
      stripeStatus = await getCreatorStripeAccount(creator.stripeAccountId);
    } catch {
      // stripeStatus remains null; section will show degraded state
    }
  }

  return (
    <OrganizationDetailTabs
      organizationId={org.id}
      name={org.name}
      createdAt={org.createdAt}
      type="creator"
      members={org.members}
      invitations={org.invitations}
      campaignsCount={org.campaigns.length}
      deleteBlocker={deletable.success ? null : deletable.message}
      overview={
        <CreatorOverviewForm
          organizationId={org.id}
          creatorId={creator.id}
          name={org.name}
          payoutMode={creator.payoutMode}
          stripeAccountId={creator.stripeAccountId}
          stripeStatus={stripeStatus}
          channels={creator.channels}
        />
      }
      campaigns={
        <CampaignsSubDataTable campaigns={org.campaigns} relatedLabel="Brand" />
      }
    />
  );
}
