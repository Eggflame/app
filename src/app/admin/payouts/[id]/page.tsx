import { ExternalLink, FileText } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import {
  StickyFooter,
  StickyFooterStatus,
} from "@/components/ui/sticky-footer";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ReleaseSinglePayoutButton } from "@/features/payouts/components/admin/release-single-payout-button";
import { getPayoutById } from "@/features/payouts/db";
import { releasablePayoutGate } from "@/features/payouts/eligibility";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { getLocale } from "@/lib/locale";

export default async function AdminPayoutDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;
  const [payout, locale] = await Promise.all([getPayoutById(id), getLocale()]);
  if (!payout) notFound();

  const invoice = payout.campaign.invoices[0] ?? null;
  const creator = payout.lineItem?.creator;
  const creatorName = creator?.organization.name ?? "—";
  const lineItemAmount = payout.lineItem?.amount ?? 0;
  const currency = payout.currency || payout.campaign.currency || "EUR";
  const released = !!payout.stripeTransferId;
  const status = released
    ? "released"
    : invoice?.stripeInvoiceStatus === "paid"
      ? "pending"
      : "awaiting_payment";

  const gate = releasablePayoutGate({
    payout: { stripeTransferId: payout.stripeTransferId },
    invoice: invoice
      ? { stripeInvoiceStatus: invoice.stripeInvoiceStatus }
      : null,
    campaign: { status: payout.campaign.status },
    lineItem: { amount: lineItemAmount },
  });

  const sbi = payout.selfBilledInvoice;

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={creatorName} />

      <div className="flex items-center gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/15 dark:bg-primary/15 dark:ring-primary/20">
          <span className="text-[15px] font-semibold tracking-tight text-primary">
            {creatorName.slice(0, 2).toUpperCase()}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[18px] font-semibold tracking-tight truncate leading-tight">
              {creatorName}
            </h1>
            <StatusBadge status={status} />
          </div>
          <div className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
            <Link
              href={`/admin/campaigns/${payout.campaign.id}`}
              className="hover:text-foreground hover:underline"
            >
              {payout.campaign.name}
            </Link>
            <span className="text-muted-foreground">·</span>
            <span>{payout.campaign.brand.organization.name}</span>
            <span className="text-muted-foreground">·</span>
            <span>Created {formatDate(payout.createdAt, { locale })}</span>
          </div>
        </div>
      </div>

      <div className="space-y-8">
        <SectionShell
          title="Payout"
          description={
            payout.lineItem?.description ||
            "Line-item payout owed to the creator."
          }
        >
          <dl className="divide-y divide-border/60 rounded-lg border bg-card/50 text-sm">
            <Row label="Creator amount">
              <span className="font-mono tabular-nums font-medium">
                {formatCurrency(lineItemAmount, currency)}
              </span>
            </Row>
            {payout.creatorCurrencyAmount != null && payout.creatorCurrency && (
              <Row label="Credited to creator">
                <span className="font-mono tabular-nums">
                  {formatCurrency(
                    payout.creatorCurrencyAmount,
                    payout.creatorCurrency,
                  )}
                </span>
              </Row>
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
                <span className="font-medium">
                  {payout.campaign.name} invoice
                </span>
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
              <Row label="Transfer ID">
                <span className="font-mono text-xs">
                  {payout.stripeTransferId}
                </span>
              </Row>
              {payout.stripeTransferAmount != null &&
                payout.stripeTransferCurrency && (
                  <Row label="Amount">
                    <span className="font-mono tabular-nums">
                      {formatCurrency(
                        payout.stripeTransferAmount,
                        payout.stripeTransferCurrency,
                      )}
                    </span>
                  </Row>
                )}
              {payout.stripeTransferCreatedAt && (
                <Row label="Created">
                  <span>
                    {formatDateTime(payout.stripeTransferCreatedAt, { locale })}
                  </span>
                </Row>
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
            sbi?.stripeInvoiceHostedUrl ? (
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
              <Row label="Number">
                <span className="font-mono text-xs">
                  {sbi.stripeInvoiceNumber ?? "—"}
                </span>
              </Row>
              <Row label="Status">
                <StatusBadge status={sbi.stripeInvoiceStatus ?? "draft"} />
              </Row>
              {sbi.stripeInvoicePaidAt && (
                <Row label="Paid">
                  <span>
                    {formatDateTime(sbi.stripeInvoicePaidAt, { locale })}
                  </span>
                </Row>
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

      {!released && (
        <StickyFooter>
          <StickyFooterStatus
            message={
              gate.eligible
                ? "Ready to release."
                : invoice?.stripeInvoiceStatus === "paid"
                  ? gate.reason
                  : "Waiting on brand invoice payment."
            }
          />
          {gate.eligible ? (
            <ReleaseSinglePayoutButton
              payoutId={payout.id}
              creatorName={creatorName}
              amountFormatted={formatCurrency(lineItemAmount, currency)}
              variant="labeled"
            />
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button size="sm" disabled>
                    Release {formatCurrency(lineItemAmount, currency)}
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>{gate.reason}</TooltipContent>
            </Tooltip>
          )}
        </StickyFooter>
      )}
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
