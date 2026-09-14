import Link from "next/link";
import { notFound } from "next/navigation";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import {
  StickyFooter,
  StickyFooterStatus,
} from "@/components/ui/sticky-footer";
import { stripeDashboardUrl } from "@/config/stripe";
import { InvoiceDetailActions } from "@/features/invoices/components/admin/invoice-detail-actions";
import { InvoiceDetailBody } from "@/features/invoices/components/admin/invoice-detail-body";
import { getInvoiceById, toEnrichedInvoice } from "@/features/invoices/db";
import {
  invoiceFooterStatus,
  projectInvoiceForDisplay,
} from "@/features/invoices/display";
import { syncInvoiceFromStripeQuietly } from "@/features/invoices/sync";
import {
  getPayoutsByCampaignId,
  toEnrichedPayouts,
} from "@/features/payouts/db";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatDate } from "@/lib/format";
import { getLocale } from "@/lib/locale";

export default async function AdminInvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;
  const [invoice, locale] = await Promise.all([
    getInvoiceById(id),
    getLocale(),
  ]);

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
        fact={
          <Link
            href={`/admin/campaigns/${enriched.campaign.id}`}
            className="hover:text-foreground hover:underline"
          >
            {enriched.campaign.name}
          </Link>
        }
        createdAt={formatDate(enriched.createdAt, { locale })}
      />

      <InvoiceDetailBody
        invoice={enriched}
        display={display}
        payouts={payouts}
        locale={locale}
      />

      <StickyFooter variant="actions">
        <StickyFooterStatus message={invoiceFooterStatus(enriched.status)} />
        <InvoiceDetailActions
          invoiceId={enriched.id}
          status={enriched.status}
          hostedInvoiceUrl={enriched.hostedInvoiceUrl ?? null}
          stripeDashboardUrl={stripeDashboardUrl(
            `invoices/${enriched.stripeInvoiceId}`,
          )}
        />
      </StickyFooter>
    </div>
  );
}
