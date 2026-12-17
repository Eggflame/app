// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { EntityHeader } from "@/components/shared/entity-header";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { TextLink } from "@/components/shared/text-link";
import { stripeDashboardUrl } from "@/config/stripe";
import { InvoiceDetailActions } from "@/features/invoices/components/admin/invoice-detail-actions";
import { InvoiceDetailBody } from "@/features/invoices/components/admin/invoice-detail-body";
import { getInvoiceById, toEnrichedInvoice } from "@/features/invoices/db";
import { projectInvoiceForDisplay } from "@/features/invoices/display";
import { syncInvoiceFromStripeQuietly } from "@/features/invoices/sync";
import {
  getPayoutsByCampaignId,
  toEnrichedPayouts,
} from "@/features/payouts/db";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatDate } from "@/lib/format";
import { getLocale } from "@/lib/locale";
import { whenObjectId } from "@/lib/object-id";

const loadInvoice = cache(whenObjectId(getInvoiceById));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  await requireAdmin();
  const { id } = await params;
  const invoice = await loadInvoice(id);
  if (!invoice) return { title: "Invoices" };
  return {
    title: `${invoice.campaign.name}, ${invoice.brand.organization.name} · Invoices`,
  };
}

export default async function AdminInvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;
  const [invoice, locale] = await Promise.all([loadInvoice(id), getLocale()]);

  if (!invoice) {
    notFound();
  }

  const synced = await syncInvoiceFromStripeQuietly(invoice.stripeInvoiceId);
  const enriched = toEnrichedInvoice(
    synced ? { ...invoice, ...synced } : invoice,
  );
  const display = projectInvoiceForDisplay({
    status: enriched.status,
    amountDueCents: enriched.amountDue,
    amountPaidCents: enriched.amountPaid,
    currency: enriched.currency,
    paidAt: enriched.paidAt,
    campaignTotalCents: enriched.campaign.totalCents,
    taxCents: enriched.taxCents,
  });

  const rawPayouts = await getPayoutsByCampaignId(invoice.campaignId);
  const payouts = toEnrichedPayouts(rawPayouts);

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={enriched.campaign.name} />

      <EntityHeader
        name={enriched.campaign.name}
        nameHref={`/admin/campaigns/${enriched.campaign.id}`}
        status={enriched.status}
        statusKind="invoice"
        fact={
          <TextLink
            href={`/admin/brands/${enriched.brand.organizationId}`}
            className="hover:text-foreground"
          >
            {enriched.brand.name}
          </TextLink>
        }
        createdAt={formatDate(enriched.createdAt, { locale })}
        actions={
          <InvoiceDetailActions
            invoiceId={enriched.id}
            status={enriched.status}
            stripeUrl={
              enriched.hostedInvoiceUrl ??
              stripeDashboardUrl(`invoices/${enriched.stripeInvoiceId}`)
            }
            invoicePdf={enriched.invoicePdf ?? null}
            hasReleasedPayout={payouts.some((p) => p.stripeTransferId != null)}
          />
        }
      />

      <InvoiceDetailBody
        invoice={enriched}
        display={display}
        payouts={payouts}
        locale={locale}
      />
    </div>
  );
}
