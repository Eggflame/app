import { ExternalLink } from "lucide-react";
import { notFound } from "next/navigation";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { getInvoiceById, toEnrichedInvoice } from "@/features/invoices/db";
import { projectInvoiceForDisplay } from "@/features/invoices/display";
import { ReleaseSinglePayoutButton } from "@/features/payouts/components/admin/release-single-payout-button";
import {
  getPayoutsByCampaignId,
  toEnrichedPayouts,
} from "@/features/payouts/db";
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
  const payouts = rawPayouts.length > 0 ? toEnrichedPayouts(rawPayouts) : [];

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
            <span>{enriched.campaign.name}</span>
            <span className="text-border">·</span>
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
          action={
            enriched.hostedInvoiceUrl && (
              <a
                href={enriched.hostedInvoiceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
              >
                View on Stripe <ExternalLink className="h-3 w-3" />
              </a>
            )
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
          description={
            payouts.length === 0
              ? "No payouts are linked to this campaign."
              : payouts.every((p) => p.transfer)
                ? "All payouts have been released."
                : enriched.status === "paid"
                  ? "Invoice is paid. Release transfers to creators."
                  : "Payouts unlock once the invoice is paid."
          }
        >
          {payouts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No creator payouts linked to this campaign.
            </p>
          ) : (
            <ul className="divide-y divide-border/60 rounded-lg border bg-card/50">
              {payouts.map((payout) => {
                const amount = payout.lineItem?.amount ?? 0;
                const canRelease =
                  enriched.status === "paid" && !payout.transfer && amount > 0;

                return (
                  <li
                    key={payout.id}
                    className="flex items-center justify-between gap-4 px-4 py-3 text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-medium truncate">
                        {payout.creator.name}
                      </span>
                      <span className="font-mono tabular-nums text-muted-foreground">
                        {formatCurrency(amount, enriched.currency)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {payout.transfer ? (
                        <Badge variant="success">Released</Badge>
                      ) : (
                        <Badge variant="outline">Pending</Badge>
                      )}
                      {canRelease && (
                        <ReleaseSinglePayoutButton
                          payoutId={payout.id}
                          creatorName={payout.creator.name}
                          amountFormatted={formatCurrency(
                            amount,
                            enriched.currency,
                          )}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </SectionShell>
      </div>
    </div>
  );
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
