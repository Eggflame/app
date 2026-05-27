import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  StickyFooter,
  StickyFooterStatus,
} from "@/components/ui/sticky-footer";
import { InvoiceDetailActions } from "@/features/invoices/components/admin/invoice-detail-actions";
import { getInvoiceById, toEnrichedInvoice } from "@/features/invoices/db";
import { projectInvoiceForDisplay } from "@/features/invoices/display";
import { getPayoutsByCampaignId } from "@/features/payouts/db";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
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
  const payoutCount = rawPayouts.length;
  const releasedCount = rawPayouts.filter((p) => p.stripeTransferId).length;
  const pendingCount = payoutCount - releasedCount;
  const pendingTotal = rawPayouts
    .filter((p) => !p.stripeTransferId)
    .reduce((sum, p) => sum + (p.lineItem?.amount ?? 0), 0);

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={enriched.brand.name} />

      <div className="flex items-center gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/15 dark:bg-primary/15 dark:ring-primary/20">
          <span className="text-[15px] font-semibold tracking-tight text-primary">
            {enriched.brand.name.slice(0, 2).toUpperCase()}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[18px] font-semibold tracking-tight truncate leading-tight">
              {enriched.brand.name}
            </h1>
            <StatusBadge status={enriched.status} />
          </div>
          <div className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
            <Link
              href={`/admin/campaigns/${enriched.campaign.id}`}
              className="hover:text-foreground hover:underline"
            >
              {enriched.campaign.name}
            </Link>
            <span className="text-muted-foreground">·</span>
            <span>Created {formatDate(enriched.createdAt, { locale })}</span>
          </div>
        </div>
      </div>

      <div className="space-y-8">
        <SectionShell
          title="Invoice"
          description={
            enriched.description || "Issued to the brand for this campaign."
          }
        >
          <dl className="divide-y divide-border/60 rounded-lg border bg-card/50 text-sm">
            <Row label="Amount">
              <div className="flex flex-col items-end leading-tight">
                <span
                  className={
                    display.isMoneyPrimary
                      ? "font-mono tabular-nums font-medium"
                      : "font-medium"
                  }
                >
                  {display.primary}
                </span>
                {display.secondary && (
                  <span className="text-xs text-muted-foreground">
                    {display.secondary}
                  </span>
                )}
              </div>
            </Row>
            <Row label="Created">
              <span>{formatDate(enriched.createdAt, { locale })}</span>
            </Row>
            {enriched.dueDate && (
              <Row label="Due">
                <span>{formatDate(enriched.dueDate, { locale })}</span>
              </Row>
            )}
            {enriched.paidAt && (
              <Row label="Paid">
                <span>{formatDateTime(enriched.paidAt, { locale })}</span>
              </Row>
            )}
          </dl>
        </SectionShell>

        <SectionShell
          title="Creator payouts"
          description="Released from this invoice. Manage them in Payouts."
        >
          {payoutCount === 0 ? (
            <div className="rounded-lg border bg-card/50 px-4 py-3 text-sm text-muted-foreground">
              No payouts linked to this campaign.
            </div>
          ) : (
            <Link
              href={`/admin/payouts?campaign=${encodeURIComponent(enriched.campaign.name)}`}
              className="group flex items-center justify-between gap-4 rounded-lg border bg-card/50 px-4 py-3 text-sm transition-colors hover:bg-muted/40"
            >
              <div className="flex items-center gap-3">
                <span className="font-medium">
                  {payoutCount} {payoutCount === 1 ? "payout" : "payouts"}
                </span>
                <span className="text-muted-foreground">
                  {pendingCount > 0
                    ? `${pendingCount} pending · ${releasedCount} released`
                    : "all released"}
                </span>
              </div>
              <div className="flex items-center gap-3 text-muted-foreground">
                {pendingCount > 0 && (
                  <span className="font-mono tabular-nums">
                    {formatCurrency(pendingTotal, enriched.currency)} pending
                  </span>
                )}
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </Link>
          )}
        </SectionShell>
      </div>

      {hasInvoiceActions(enriched.status, enriched.hostedInvoiceUrl) && (
        <StickyFooter>
          <StickyFooterStatus message={invoiceFooterStatus(enriched.status)} />
          <InvoiceDetailActions
            invoiceId={enriched.id}
            status={enriched.status}
            hostedInvoiceUrl={enriched.hostedInvoiceUrl ?? null}
          />
        </StickyFooter>
      )}
    </div>
  );
}

function hasInvoiceActions(
  status: string,
  hostedInvoiceUrl: string | null,
): boolean {
  return (
    status === "draft" ||
    status === "open" ||
    status === "uncollectible" ||
    !!hostedInvoiceUrl
  );
}

function invoiceFooterStatus(status: string): string {
  if (status === "draft") return "Draft, not yet sent to the brand.";
  if (status === "open") return "Awaiting brand payment.";
  if (status === "uncollectible") return "Marked uncollectible.";
  if (status === "paid") return "Paid in full.";
  if (status === "void") return "Voided.";
  return "";
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(140px,_1fr)_2fr] items-center gap-4 px-4 py-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}
