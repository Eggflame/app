// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { TextLink } from "@/components/shared/text-link";
import { stripeDashboardUrl } from "@/config/stripe";
import { DeleteOrganizationSection } from "@/features/admins/components/delete-organization-section";
import { OrganizationDetailTabs } from "@/features/admins/components/organization-detail-tabs";
import { canDeleteOrganization } from "@/features/admins/db";
import { AdminApiKeys } from "@/features/api-keys/components/admin-api-keys";
import { getOrganizationApiKeys } from "@/features/api-keys/db";
import { getLatestInvitationSentAt } from "@/features/auth/db";
import { filterCampaignsByStatus } from "@/features/campaigns/components/admin/campaign-status-filter";
import { CampaignsSubDataTable } from "@/features/campaigns/components/admin/campaigns-sub-data-table";
import { CreatorOverviewForm } from "@/features/creators/components/admin/creator-overview-form";
import { InviteButton } from "@/features/creators/components/admin/invite-button";
import { SelfBillingSection } from "@/features/creators/components/admin/self-billing-section";
import {
  deriveOwedByCreator,
  getCreatorDetail,
  getOwedPayoutsForCreator,
} from "@/features/creators/db";
import { deriveCreatorStage } from "@/features/creators/stage";
import { getCreatorStripeAccount } from "@/features/creators/stripe-account";
import { deriveVatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatCurrency, formatDate } from "@/lib/format";
import { getLocale } from "@/lib/locale";
import { asCents } from "@/lib/money";
import { whenObjectId } from "@/lib/object-id";

const loadCreator = cache(whenObjectId(getCreatorDetail));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  await requireAdmin();
  const { id } = await params;
  const org = await loadCreator(id);
  return { title: org ? `${org.name} · Creators` : "Creators" };
}

export default async function CreatorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const org = await loadCreator(id);

  if (!org?.creator) {
    notFound();
  }

  const creator = org.creator;
  const owner = org.members.find((m) => m.role === "owner")?.user ?? null;
  const hasPassword = !!owner && owner.accounts.length > 0;
  const stage = deriveCreatorStage({
    hasPassword,
    hasStripeAccount: !!creator.stripeAccountId,
    stripeVerified: creator.stripeVerified,
  });

  const [deletable, owedPayouts, invitationSentAt, apiKeys, locale] =
    await Promise.all([
      canDeleteOrganization(org.id),
      getOwedPayoutsForCreator(creator.id),
      owner && !hasPassword ? getLatestInvitationSentAt(owner.email) : null,
      getOrganizationApiKeys(org.id),
      getLocale(),
    ]);

  const owed =
    deriveOwedByCreator(
      owedPayouts.map((payout) => ({
        currency: payout.currency,
        lineItem: payout.lineItem && {
          creatorId: payout.lineItem.creatorId,
          amount: asCents(payout.lineItem.amount),
        },
      })),
    ).get(creator.id) ?? null;
  const vatTreatment = deriveVatTreatment(creator);
  const payoutsHref = `/admin/payouts?q=${encodeURIComponent(org.name)}`;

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
      members={org.members}
      invitations={org.invitations}
      campaignsCount={filterCampaignsByStatus(org.campaigns, []).length}
      status={stage}
      statusKind="creatorStage"
      emailLocked={!!creator.stripeAccountId}
      actions={
        owner && !hasPassword ? (
          <InviteButton email={owner.email} sentBefore={!!invitationSentAt} />
        ) : null
      }
      fact={
        <>
          {owner ? `${owner.email} · ` : null}
          {invitationSentAt
            ? `Invite sent ${formatDate(invitationSentAt)} · `
            : null}
          <TextLink href={payoutsHref} className="hover:text-foreground">
            {owed
              ? `${formatCurrency(owed.totalCents, owed.currency)} owed · ${owedPayouts.length} pending payout${owedPayouts.length === 1 ? "" : "s"}`
              : "Nothing owed"}
          </TextLink>
        </>
      }
      overview={
        <div className="space-y-10">
          <CreatorOverviewForm
            organizationId={org.id}
            name={org.name}
            internalNotes={org.internalNotes}
            payoutMode={creator.payoutMode}
            stripeAccountId={creator.stripeAccountId}
            stripeAccountUrl={
              creator.stripeAccountId
                ? stripeDashboardUrl(
                    `/connect/accounts/${creator.stripeAccountId}`,
                  )
                : null
            }
            stripeStatus={stripeStatus}
            vatTreatment={vatTreatment}
            taxIdTypes={creator.taxIdTypes}
            channels={creator.channels}
          />
          <SelfBillingSection agreedAt={creator.selfBillingAgreedAt} />
          <SectionShell
            title="API keys"
            description="Members create keys in their Settings. Revoking a key blocks it right away."
          >
            <AdminApiKeys
              organizationId={org.id}
              keys={apiKeys}
              locale={locale}
            />
          </SectionShell>
          <DeleteOrganizationSection
            organizationId={org.id}
            organizationName={org.name}
            type="creator"
            blocker={deletable.success ? null : deletable.message}
          />
        </div>
      }
      campaigns={
        <CampaignsSubDataTable campaigns={org.campaigns} relatedLabel="Brand" />
      }
    />
  );
}
