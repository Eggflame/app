import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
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

const loadInvoice = cache(getInvoiceById);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  await requireAdmin();
  const { id } = await params;
  const invoice = await loadInvoice(id);
  if (!invoice) return { title: "Invoices" };
  const { brand, campaign } = toEnrichedInvoice(invoice);
  return { title: `${brand.name}, ${campaign.name} · Invoices` };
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
      <BreadcrumbOverride segment={id} label={enriched.brand.name} />

      <EntityHeader
        name={enriched.brand.name}
        nameHref={`/admin/brands/${enriched.brand.organizationId}`}
        status={enriched.status}
        statusKind="invoice"
        fact={
          <Link
            href={`/admin/campaigns/${enriched.campaign.id}`}
            className="hover:text-foreground hover:underline"
          >
            {enriched.campaign.name}
          </Link>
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
