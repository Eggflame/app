import Link from "next/link";
import { ExternalLinkIcon } from "@/components/icons";
import { DetailRow } from "@/components/shared/admin/shared/detail-row";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { StatusBadge } from "@/components/shared/status-badge";
import { stripeDashboardUrl } from "@/config/stripe";
import { deriveBrandVatTreatment } from "@/features/brands/vat-treatment";
import { buildSettlementTotals } from "@/features/campaigns/components/admin/campaign-settlement/totals";
import {
  grossCents,
  invoiceIncludesVat,
  NL_VAT_INCLUSIVE_LABEL,
  storedInvoiceLine,
  vatCents,
} from "@/features/campaigns/invoice-totals";
import {
  isCampaignLocked,
  LOCKED_CAMPAIGN_MESSAGE,
} from "@/features/campaigns/lock";
import { LinkTransferForm } from "@/features/payouts/components/admin/link-transfer-form";
import type { getPayoutById } from "@/features/payouts/db";
import {
  isSelfBillingRetryable,
  isTransferFullyReversed,
  storedTransferFacts,
} from "@/features/payouts/transfer-state";
import { RetrySelfBilledInvoiceButton } from "@/features/self-billed-invoices/components/admin/retry-button";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { asCents, type Cents, subtractCents, sumCents } from "@/lib/money";

type Payout = NonNullable<Awaited<ReturnType<typeof getPayoutById>>>;

export function PayoutDetailBody({
  payout,
  locale,
  creatorCurrencyEstimate,
}: {
  payout: Payout;
  locale: string;
  creatorCurrencyEstimate: { cents: Cents; currency: string } | null;
}) {
  const invoiceRow = payout.campaign.invoices[0] ?? null;
  const invoice = invoiceRow && {
    ...invoiceRow,
    stripeInvoiceAmountDue: asCents(invoiceRow.stripeInvoiceAmountDue),
    stripeInvoiceAmountPaid: asCents(invoiceRow.stripeInvoiceAmountPaid),
    stripeInvoiceTax: asCents(invoiceRow.stripeInvoiceTax),
    amountRefunded: asCents(invoiceRow.amountRefunded),
    amountCredited: asCents(invoiceRow.amountCredited),
  };
  const line = payout.lineItem ? storedInvoiceLine(payout.lineItem) : null;
  const lineItemAmount = line?.amountCents ?? sumCents();
  const lineItemVatTreatment = line?.vatTreatment ?? "none";
  const lineItemVat = vatCents(lineItemAmount, lineItemVatTreatment);
  const currency = payout.currency || payout.campaign.currency || "EUR";
  const released = !!payout.stripeTransferId;
  const sbi = payout.selfBilledInvoice;
  const sbiCurrency = sbi?.stripeInvoiceCurrency ?? currency;
  const transferFacts = storedTransferFacts(payout);
  const reversed = isTransferFullyReversed(transferFacts);
  const selfBillingFailed = isSelfBillingRetryable({
    ...transferFacts,
    selfBillingStatus: payout.selfBillingStatus,
  });

  const brandVatTreatment = deriveBrandVatTreatment(payout.campaign.brand);
  const { invoiceTotal: shownInvoiceTotal } = buildSettlementTotals(
    payout.campaign.lineItems.map(storedInvoiceLine),
    asCents(payout.campaign.platformFeeAmount),
    invoice,
    brandVatTreatment,
  );
  const shownInvoiceIncludesVat = invoice?.stripeInvoiceAmountDue
    ? invoiceIncludesVat(invoice)
    : brandVatTreatment === "nl_vat";

  const creditedToCreator =
    released && !reversed
      ? payout.creatorCurrencyAmount != null && payout.creatorCurrency
        ? {
            cents: asCents(payout.creatorCurrencyAmount),
            currency: payout.creatorCurrency,
          }
        : payout.stripeTransferAmount != null &&
            payout.stripeTransferCurrency &&
            payout.stripeTransferCurrency.toUpperCase() !==
              currency.toUpperCase()
          ? {
              cents: asCents(payout.stripeTransferAmount),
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
        <dl className="max-w-xl divide-y divide-border text-sm">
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
            className="flex max-w-xl items-center justify-between gap-4 rounded-lg border bg-card/50 px-4 py-3 text-sm transition-colors hover:bg-muted/40"
          >
            <div className="flex items-center gap-3">
              <div className="flex flex-col leading-tight">
                <span className="font-medium">
                  {payout.campaign.brand.organization.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {payout.campaign.name} invoice
                </span>
              </div>
              <StatusBadge
                status={invoice.stripeInvoiceStatus ?? "draft"}
                kind="invoice"
              />
            </div>
            <div className="flex items-center gap-3 text-muted-foreground">
              <span className="flex flex-col items-end leading-tight">
                <span className="font-mono tabular-nums">
                  {formatCurrency(
                    shownInvoiceTotal,
                    invoice.currency ?? currency,
                  )}
                </span>
                {shownInvoiceIncludesVat && (
                  <span className="text-xs">{NL_VAT_INCLUSIVE_LABEL}</span>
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
          <p className="text-sm text-muted-foreground">Not invoiced yet.</p>
        )}
      </SectionShell>

      <SectionShell
        title="Transfer"
        description="Stripe Connect transfer from the platform to the creator's connected account."
      >
        {released ? (
          <dl className="max-w-xl divide-y divide-border text-sm">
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
                      asCents(payout.stripeTransferAmount),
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
          <div className="text-sm">
            <p className="text-muted-foreground">Not released yet.</p>
            {isCampaignLocked(payout.campaign) ? (
              <p className="text-muted-foreground">{LOCKED_CAMPAIGN_MESSAGE}</p>
            ) : (
              <LinkTransferForm
                payoutId={payout.id}
                offerVatInclusive={lineItemVatTreatment === "nl_vat"}
              />
            )}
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
          <dl className="max-w-xl divide-y divide-border text-sm">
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
            {invoiceIncludesVat(sbi) && sbi.stripeInvoiceAmount != null && (
              <>
                <DetailRow label="Net">
                  <span className="font-mono tabular-nums">
                    {formatCurrency(
                      subtractCents(
                        asCents(sbi.stripeInvoiceAmount),
                        asCents(sbi.stripeInvoiceTax) ?? sumCents(),
                      ),
                      sbiCurrency,
                    )}
                  </span>
                </DetailRow>
                <DetailRow label="VAT">
                  <span className="font-mono tabular-nums">
                    {formatCurrency(
                      asCents(sbi.stripeInvoiceTax) ?? sumCents(),
                      sbiCurrency,
                    )}
                  </span>
                </DetailRow>
                <DetailRow label="Total">
                  <span className="font-mono tabular-nums font-medium">
                    {formatCurrency(
                      asCents(sbi.stripeInvoiceAmount),
                      sbiCurrency,
                    )}
                  </span>
                </DetailRow>
              </>
            )}
            <DetailRow label="Status">
              <StatusBadge
                status={sbi.stripeInvoiceStatus ?? "draft"}
                kind="invoice"
              />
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
          <p className="text-sm text-muted-foreground">
            {reversed
              ? "Transfer reversed. No self-billed invoice is due."
              : payout.selfBillingStatus === "failed"
                ? "Self-billing failed. Retry once the issue is resolved."
                : "Pending, issued automatically after release."}
          </p>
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
      className="inline-flex items-center gap-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground text-link"
    >
      {children}
      <ExternalLinkIcon className="size-3" />
    </a>
  );
}
