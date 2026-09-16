import { ArrowUpRight, FileText } from "lucide-react";
import Link from "next/link";
import { DetailRow } from "@/components/shared/admin/shared/detail-row";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { StatusBadge } from "@/components/shared/status-badge";
import { stripeDashboardUrl } from "@/config/stripe";
import { deriveBrandVatTreatment } from "@/features/brands/vat-treatment";
import {
  campaignInvoiceTotals,
  grossCents,
  invoiceLineFromLineItem,
  vatCents,
} from "@/features/campaigns/invoice-totals";
import type { getPayoutById } from "@/features/payouts/db";
import { RetrySelfBilledInvoiceButton } from "@/features/self-billed-invoices/components/admin/retry-button";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";

type Payout = NonNullable<Awaited<ReturnType<typeof getPayoutById>>>;

export function PayoutDetailBody({
  payout,
  locale,
  creatorCurrencyEstimate,
}: {
  payout: Payout;
  locale: string;
  creatorCurrencyEstimate: { cents: number; currency: string } | null;
}) {
  const invoice = payout.campaign.invoices[0] ?? null;
  const line = payout.lineItem
    ? invoiceLineFromLineItem(payout.lineItem)
    : null;
  const lineItemAmount = line?.amountCents ?? 0;
  const lineItemVatTreatment = line?.vatTreatment ?? "none";
  const lineItemVat = vatCents(lineItemAmount, lineItemVatTreatment);
  const currency = payout.currency || payout.campaign.currency || "EUR";
  const released = !!payout.stripeTransferId;
  const sbi = payout.selfBilledInvoice;
  const sbiCurrency = sbi?.stripeInvoiceCurrency ?? currency;
  const selfBillingFailed = payout.selfBillingStatus === "failed" && released;

  const brandVatTreatment = deriveBrandVatTreatment(payout.campaign.brand);
  const preTaxInvoiceTotal = campaignInvoiceTotals({
    lines: payout.campaign.lineItems.map(invoiceLineFromLineItem),
    platformFeeAmount: payout.campaign.platformFeeAmount,
  }).total;
  const expectedInvoiceTotal =
    preTaxInvoiceTotal + vatCents(preTaxInvoiceTotal, brandVatTreatment);
  const invoiceHasVat =
    (invoice?.stripeInvoiceTax ?? 0) > 0 ||
    ((invoice?.stripeInvoiceStatus ?? "draft") === "draft" &&
      (invoice?.stripeInvoiceAmountDue ?? 0) === 0 &&
      brandVatTreatment === "nl_vat");

  const creditedToCreator = released
    ? payout.creatorCurrencyAmount != null && payout.creatorCurrency
      ? {
          cents: payout.creatorCurrencyAmount,
          currency: payout.creatorCurrency,
        }
      : payout.stripeTransferAmount != null &&
          payout.stripeTransferCurrency &&
          payout.stripeTransferCurrency.toUpperCase() !== currency.toUpperCase()
        ? {
            cents: payout.stripeTransferAmount,
            currency: payout.stripeTransferCurrency,
          }
        : null
    : null;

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
            <div className="flex flex-col items-end leading-tight">
              <span className="font-mono tabular-nums font-medium">
                {formatCurrency(lineItemAmount, currency)}
              </span>
              {creatorCurrencyEstimate && (
                <span className="mt-0.5 font-mono text-xs tabular-nums text-muted-foreground">
                  ≈{" "}
                  {formatCurrency(
                    creatorCurrencyEstimate.cents,
                    creatorCurrencyEstimate.currency,
                  )}
                </span>
              )}
            </div>
          </DetailRow>
          {lineItemVatTreatment === "nl_vat" && (
            <>
              <DetailRow label="Creator VAT">
                <span className="font-mono tabular-nums">
                  {formatCurrency(lineItemVat, currency)}
                </span>
              </DetailRow>
              <DetailRow label="Gross amount">
                <span className="font-mono tabular-nums font-medium">
                  {formatCurrency(
                    grossCents(lineItemAmount, lineItemVatTreatment),
                    currency,
                  )}
                </span>
              </DetailRow>
            </>
          )}
          {creditedToCreator && (
            <DetailRow label="Credited to creator">
              <span className="font-mono tabular-nums">
                {formatCurrency(
                  creditedToCreator.cents,
                  creditedToCreator.currency,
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
              <span className="flex flex-col items-end leading-tight">
                <span className="font-mono tabular-nums">
                  {formatCurrency(
                    (invoice.stripeInvoiceStatus ?? "draft") === "draft" &&
                      (invoice.stripeInvoiceAmountDue ?? 0) === 0
                      ? expectedInvoiceTotal
                      : (invoice.stripeInvoiceAmountDue ??
                          expectedInvoiceTotal),
                    invoice.currency ?? currency,
                  )}
                </span>
                {invoiceHasVat && (
                  <span className="text-xs">incl. 21% VAT</span>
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
              <CardLink
                href={stripeDashboardUrl(
                  `connect/transfers/${payout.stripeTransferId}`,
                )}
              >
                <span className="font-mono">{payout.stripeTransferId}</span>
              </CardLink>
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
          ) : null
        }
      >
        {sbi ? (
          <dl className="divide-y divide-border/60 rounded-lg border bg-card/50 text-sm">
            {sbi.stripeInvoiceNumber && (
              <DetailRow label="Number">
                {sbi.stripeInvoiceHostedUrl ? (
                  <CardLink href={sbi.stripeInvoiceHostedUrl}>
                    <span className="font-mono">{sbi.stripeInvoiceNumber}</span>
                  </CardLink>
                ) : (
                  <span className="font-mono text-xs">
                    {sbi.stripeInvoiceNumber}
                  </span>
                )}
              </DetailRow>
            )}
            {sbi.stripeInvoiceTax != null &&
              sbi.stripeInvoiceTax > 0 &&
              sbi.stripeInvoiceAmount != null && (
                <>
                  <DetailRow label="Net">
                    <span className="font-mono tabular-nums">
                      {formatCurrency(
                        sbi.stripeInvoiceAmount - sbi.stripeInvoiceTax,
                        sbiCurrency,
                      )}
                    </span>
                  </DetailRow>
                  <DetailRow label="VAT">
                    <span className="font-mono tabular-nums">
                      {formatCurrency(sbi.stripeInvoiceTax, sbiCurrency)}
                    </span>
                  </DetailRow>
                  <DetailRow label="Total">
                    <span className="font-mono tabular-nums font-medium">
                      {formatCurrency(sbi.stripeInvoiceAmount, sbiCurrency)}
                    </span>
                  </DetailRow>
                </>
              )}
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
              : "Pending, issued automatically after release."}
          </div>
        )}
      </SectionShell>
    </div>
  );
}

function CardLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-0.5 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
    >
      {children}
      <ArrowUpRight className="size-3" />
    </a>
  );
}
