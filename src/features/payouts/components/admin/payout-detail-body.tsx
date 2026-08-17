import { ExternalLink, FileText } from "lucide-react";
import Link from "next/link";
import { DetailRow } from "@/components/shared/admin/shared/detail-row";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Placeholder } from "@/components/shared/placeholder";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { getPayoutById } from "@/features/payouts/db";
import { RetrySelfBilledInvoiceButton } from "@/features/self-billed-invoices/components/admin/retry-button";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";

type Payout = NonNullable<Awaited<ReturnType<typeof getPayoutById>>>;

export function PayoutDetailBody({
  payout,
  locale,
}: {
  payout: Payout;
  locale: string;
}) {
  const invoice = payout.campaign.invoices[0] ?? null;
  const lineItemAmount = payout.lineItem?.amount ?? 0;
  const currency = payout.currency || payout.campaign.currency || "EUR";
  const released = !!payout.stripeTransferId;
  const sbi = payout.selfBilledInvoice;
  const selfBillingFailed = payout.selfBillingStatus === "failed" && released;

  return (
    <div className="space-y-8">
      <SectionShell
        title="Payout"
        description={
          payout.lineItem?.description ||
          "Line-item payout owed to the creator."
        }
      >
        <dl className="divide-y divide-border/60 rounded-lg border bg-card/50 text-sm">
          <DetailRow label="Creator amount">
            <span className="font-mono tabular-nums font-medium">
              {formatCurrency(lineItemAmount, currency)}
            </span>
          </DetailRow>
          {payout.creatorCurrencyAmount != null && payout.creatorCurrency && (
            <DetailRow label="Credited to creator">
              <span className="font-mono tabular-nums">
                {formatCurrency(
                  payout.creatorCurrencyAmount,
                  payout.creatorCurrency,
                )}
              </span>
            </DetailRow>
          )}
        </dl>
      </SectionShell>

      <SectionShell
        title="Brand invoice"
        description="The invoice the brand pays. Payout unlocks once it is paid."
      >
        {invoice ? (
          <Link
            href={`/admin/invoices/${invoice.id}`}
            className="flex items-center justify-between gap-4 rounded-lg border bg-card/50 px-4 py-3 text-sm transition-colors hover:bg-muted/40"
          >
            <div className="flex items-center gap-3">
              <FileText className="size-4 text-muted-foreground" />
              <div className="flex flex-col leading-tight">
                <span className="font-medium">
                  {payout.campaign.brand.organization.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {payout.campaign.name} invoice
                </span>
              </div>
              <StatusBadge status={invoice.stripeInvoiceStatus ?? "draft"} />
            </div>
            <div className="flex items-center gap-3 text-muted-foreground">
              <span className="font-mono tabular-nums">
                {formatCurrency(
                  invoice.stripeInvoiceAmountDue ??
                    payout.campaign.platformFeeAmount +
                      payout.campaign.lineItems.reduce(
                        (s, li) => s + li.amount,
                        0,
                      ),
                  invoice.currency ?? currency,
                )}
              </span>
              {invoice.stripeInvoicePaidAt && (
                <span>
                  paid {formatDate(invoice.stripeInvoicePaidAt, { locale })}
                </span>
              )}
            </div>
          </Link>
        ) : (
          <div className="rounded-lg border bg-card/50 px-4 py-3 text-sm text-muted-foreground">
            No invoice linked yet.
          </div>
        )}
      </SectionShell>

      <SectionShell
        title="Transfer"
        description="Stripe Connect transfer from the platform to the creator's connected account."
      >
        {released ? (
          <dl className="divide-y divide-border/60 rounded-lg border bg-card/50 text-sm">
            <DetailRow label="Transfer ID">
              <span className="font-mono text-xs">
                {payout.stripeTransferId}
              </span>
            </DetailRow>
            {payout.stripeTransferAmount != null &&
              payout.stripeTransferCurrency && (
                <DetailRow label="Amount">
                  <span className="font-mono tabular-nums">
                    {formatCurrency(
                      payout.stripeTransferAmount,
                      payout.stripeTransferCurrency,
                    )}
                  </span>
                </DetailRow>
              )}
            {payout.stripeTransferCreatedAt && (
              <DetailRow label="Created">
                <span>
                  {formatDateTime(payout.stripeTransferCreatedAt, { locale })}
                </span>
              </DetailRow>
            )}
          </dl>
        ) : (
          <div className="rounded-lg border bg-card/50 px-4 py-3 text-sm text-muted-foreground">
            Not released yet.
          </div>
        )}
      </SectionShell>

      <SectionShell
        title="Self-billed invoice"
        description="Issued on the creator's connected account once the transfer settles."
        action={
          selfBillingFailed ? (
            <RetrySelfBilledInvoiceButton payoutId={payout.id} />
          ) : sbi?.stripeInvoiceHostedUrl ? (
            <Button variant="outline" size="sm" asChild>
              <a
                href={sbi.stripeInvoiceHostedUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink />
                View on Stripe
              </a>
            </Button>
          ) : null
        }
      >
        {sbi ? (
          <dl className="divide-y divide-border/60 rounded-lg border bg-card/50 text-sm">
            <DetailRow label="Number">
              {sbi.stripeInvoiceNumber ? (
                <span className="font-mono text-xs">
                  {sbi.stripeInvoiceNumber}
                </span>
              ) : (
                <Placeholder tone="muted" />
              )}
            </DetailRow>
            <DetailRow label="Status">
              <StatusBadge status={sbi.stripeInvoiceStatus ?? "draft"} />
            </DetailRow>
            {sbi.stripeInvoicePaidAt && (
              <DetailRow label="Paid">
                <span>
                  {formatDateTime(sbi.stripeInvoicePaidAt, { locale })}
                </span>
              </DetailRow>
            )}
          </dl>
        ) : (
          <div className="rounded-lg border bg-card/50 px-4 py-3 text-sm text-muted-foreground">
            {payout.selfBillingStatus === "failed"
              ? "Self-billing failed. Retry once the issue is resolved."
              : "Pending — issued automatically after release."}
          </div>
        )}
      </SectionShell>
    </div>
  );
}
