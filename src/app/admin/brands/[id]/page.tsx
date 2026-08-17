import Link from "next/link";
import { notFound } from "next/navigation";
import { OrganizationDetailTabs } from "@/features/admins/components/organization-detail-tabs";
import { canDeleteOrganization } from "@/features/admins/db";
import { BrandOverviewForm } from "@/features/brands/components/admin/brand-overview-form";
import {
  deriveOpenInvoicesSummary,
  getBrandDetail,
  isBrandCurrencyLocked,
} from "@/features/brands/db";
import { CampaignsSubDataTable } from "@/features/campaigns/components/admin/campaigns-sub-data-table";
import { NewCampaignButton } from "@/features/campaigns/components/admin/new-campaign-button";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatCurrency } from "@/lib/format";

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

  const { count: openInvoiceCount, totalCents: outstandingCents } =
    deriveOpenInvoicesSummary(brand.invoices);
  const invoicesHref = `/admin/invoices?brand=${encodeURIComponent(org.name)}`;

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
      fact={
        <Link
          href={invoicesHref}
          className="hover:text-foreground hover:underline"
        >
          {openInvoiceCount === 0
            ? "No unpaid invoices"
            : `${formatCurrency(outstandingCents, brand.currency)} unpaid · ${openInvoiceCount} open invoice${openInvoiceCount === 1 ? "" : "s"}`}
        </Link>
      }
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
