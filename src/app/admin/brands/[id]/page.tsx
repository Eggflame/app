import { notFound } from "next/navigation";
import { OrganizationDetailTabs } from "@/features/admins/components/organization-detail-tabs";
import { canDeleteOrganization } from "@/features/admins/db";
import { BrandOverviewForm } from "@/features/brands/components/admin/brand-overview-form";
import { getBrandDetail, isBrandCurrencyLocked } from "@/features/brands/db";
import { CampaignsSubDataTable } from "@/features/campaigns/components/admin/campaigns-sub-data-table";
import { NewCampaignButton } from "@/features/campaigns/components/admin/new-campaign-button";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function BrandDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const org = await getBrandDetail(id);

  if (!org?.brand) {
    notFound();
  }

  const brand = org.brand;
  const [currencyLocked, deletable] = await Promise.all([
    isBrandCurrencyLocked(brand.id),
    canDeleteOrganization(org.id),
  ]);

  return (
    <OrganizationDetailTabs
      organizationId={org.id}
      name={org.name}
      createdAt={org.createdAt}
      type="brand"
      members={org.members}
      invitations={org.invitations}
      campaignsCount={brand.campaigns.length}
      deleteBlocker={deletable.success ? null : deletable.message}
      overview={
        <BrandOverviewForm
          organizationId={org.id}
          name={org.name}
          stripeCustomerId={brand.stripeCustomerId}
          billingEmail={brand.billingEmail}
          billingAddress={brand.billingAddress}
          taxId={brand.taxId}
          taxIdType={brand.taxIdType}
          currency={brand.currency}
          currencyLocked={currencyLocked}
          paymentTerms={brand.paymentTerms}
          autoFinalizeInvoices={brand.autoFinalizeInvoices}
        />
      }
      campaigns={
        <CampaignsSubDataTable
          campaigns={brand.campaigns}
          relatedLabel="Creator"
          toolbarActions={<NewCampaignButton brandId={brand.id} />}
        />
      }
    />
  );
}
