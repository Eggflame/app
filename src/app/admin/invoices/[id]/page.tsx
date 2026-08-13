import Link from "next/link";
import { notFound } from "next/navigation";
import { DetailHeader } from "@/components/shared/admin/shared/detail-header";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import {
  StickyFooter,
  StickyFooterStatus,
} from "@/components/ui/sticky-footer";
import { InvoiceDetailActions } from "@/features/invoices/components/admin/invoice-detail-actions";
import { InvoiceDetailBody } from "@/features/invoices/components/admin/invoice-detail-body";
import { getInvoiceById, toEnrichedInvoice } from "@/features/invoices/db";
import {
  hasInvoiceActions,
  invoiceFooterStatus,
  projectInvoiceForDisplay,
} from "@/features/invoices/display";
import { getPayoutsByCampaignId } from "@/features/payouts/db";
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

  const enriched = toEnrichedInvoice(invoice);
  const display = projectInvoiceForDisplay({
    status: enriched.status,
    amountDueCents: enriched.amountDue,
    amountPaidCents: enriched.amountPaid,
    currency: enriched.currency,
    paidAt: enriched.paidAt,
    campaignTotalCents: enriched.campaign.totalCents,
  });

  const rawPayouts = await getPayoutsByCampaignId(invoice.campaignId);
  const releasedCount = rawPayouts.filter((p) => p.stripeTransferId).length;
  const payouts = {
    count: rawPayouts.length,
    releasedCount,
    pendingCount: rawPayouts.length - releasedCount,
    pendingTotal: rawPayouts
      .filter((p) => !p.stripeTransferId)
      .reduce((sum, p) => sum + (p.lineItem?.amount ?? 0), 0),
  };

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={enriched.brand.name} />

      <DetailHeader
        name={enriched.brand.name}
        status={enriched.status}
        subtitle={
          <>
            <Link
              href={`/admin/campaigns/${enriched.campaign.id}`}
              className="hover:text-foreground hover:underline"
            >
              {enriched.campaign.name}
            </Link>
            <span className="text-muted-foreground">·</span>
            <span>Created {formatDate(enriched.createdAt, { locale })}</span>
          </>
        }
      />

      <InvoiceDetailBody
        invoice={enriched}
        display={display}
        payouts={payouts}
        locale={locale}
      />

      {hasInvoiceActions(enriched.status, enriched.hostedInvoiceUrl) && (
        <StickyFooter>
          <StickyFooterStatus message={invoiceFooterStatus(enriched.status)} />
          <InvoiceDetailActions
            invoiceId={enriched.id}
            status={enriched.status}
            hostedInvoiceUrl={enriched.hostedInvoiceUrl ?? null}
            description={enriched.description}
            dueDate={enriched.dueDate}
          />
        </StickyFooter>
      )}
    </div>
  );
}
