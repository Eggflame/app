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
import { BrandOverviewForm } from "@/features/brands/components/admin/brand-overview-form";
import {
  deriveOpenInvoicesSummary,
  getBrandDetail,
  isBrandCurrencyLocked,
} from "@/features/brands/db";
import { filterCampaignsByStatus } from "@/features/campaigns/components/admin/campaign-status-filter";
import { CampaignsSubDataTable } from "@/features/campaigns/components/admin/campaigns-sub-data-table";
import { NewCampaignButton } from "@/features/campaigns/components/admin/new-campaign-button";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatCurrency } from "@/lib/format";
import { getLocale } from "@/lib/locale";
import { asCents } from "@/lib/money";
import { whenObjectId } from "@/lib/object-id";

const loadBrand = cache(whenObjectId(getBrandDetail));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  await requireAdmin();
  const { id } = await params;
  const org = await loadBrand(id);
  return { title: org ? `${org.name} · Brands` : "Brands" };
}

export default async function BrandDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const org = await loadBrand(id);

  if (!org?.brand) {
    notFound();
  }

  const brand = org.brand;
  const [currencyLocked, deletable, apiKeys, locale] = await Promise.all([
    isBrandCurrencyLocked(brand.id),
    canDeleteOrganization(org.id),
    getOrganizationApiKeys(org.id),
    getLocale(),
  ]);

  const { count: openInvoiceCount, totalCents: outstandingCents } =
    deriveOpenInvoicesSummary(
      brand.invoices.map((invoice) => ({
        stripeInvoiceStatus: invoice.stripeInvoiceStatus,
        stripeInvoiceAmountDue: asCents(invoice.stripeInvoiceAmountDue),
        stripeInvoiceAmountPaid: asCents(invoice.stripeInvoiceAmountPaid),
      })),
    );
  const invoicesHref = `/admin/invoices?q=${encodeURIComponent(org.name)}`;

  return (
    <OrganizationDetailTabs
      organizationId={org.id}
      name={org.name}
      createdAt={org.createdAt}
      members={org.members}
      invitations={org.invitations}
      campaignsCount={filterCampaignsByStatus(brand.campaigns, []).length}
      fact={
        <TextLink href={invoicesHref} className="hover:text-foreground">
          {openInvoiceCount === 0
            ? "No unpaid invoices"
            : `${formatCurrency(outstandingCents, brand.currency)} unpaid · ${openInvoiceCount} open invoice${openInvoiceCount === 1 ? "" : "s"}`}
        </TextLink>
      }
      overview={
        <div className="space-y-10">
          <BrandOverviewForm
            organizationId={org.id}
            name={org.name}
            internalNotes={org.internalNotes}
            stripeCustomerId={brand.stripeCustomerId}
            stripeCustomerUrl={
              brand.stripeCustomerId
                ? stripeDashboardUrl(`/customers/${brand.stripeCustomerId}`)
                : null
            }
            billingEmail={brand.billingEmail}
            invoiceRecipients={brand.invoiceRecipients}
            billingAddress={brand.billingAddress}
            taxId={brand.taxId}
            taxIdType={brand.taxIdType}
            currency={brand.currency}
            currencyLocked={currencyLocked}
            paymentTerms={brand.paymentTerms}
          />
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
            type="brand"
            blocker={deletable.success ? null : deletable.message}
          />
        </div>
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
