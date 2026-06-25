import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { LineItemPreviewRow } from "@/features/campaigns/components/admin/campaign-line-items-table";
import { DeliverableBlock } from "@/features/deliverables/components/admin/deliverable-block";
import { ReleaseSinglePayoutButton } from "@/features/payouts/components/admin/release-single-payout-button";
import type { EnrichedPayout } from "@/features/payouts/db";
import { releasablePayoutGate } from "@/features/payouts/eligibility";
import { RetrySelfBilledInvoiceButton } from "@/features/self-billed-invoices/components/admin/retry-button";
import type { Campaign } from "@/generated/prisma/client";
import { formatCurrency } from "@/lib/format";

interface Props {
  campaign: Campaign & { brand: { organization: { name: string } } | null };
  previewRows: LineItemPreviewRow[];
  payouts: EnrichedPayout[];
  invoiceStatus: string | null;
}

export function CampaignReadOnlyDetails({
  campaign,
  previewRows,
  payouts,
  invoiceStatus,
}: Props) {
  const payoutByLineItemId = new Map<string, EnrichedPayout>();
  for (const p of payouts) {
    if (p.lineItem?.id) payoutByLineItemId.set(p.lineItem.id, p);
  }

  return (
    <div className="space-y-8">
      <DetailGrid
        brandName={campaign.brand?.organization.name ?? "—"}
        name={campaign.name}
        brief={campaign.brief}
        referenceId={campaign.referenceId}
      />
      <LineItemsList
        rows={previewRows}
        campaignCurrency={campaign.currency}
        platformFeeAmountCents={campaign.platformFeeAmount}
        payoutByLineItemId={payoutByLineItemId}
        invoiceStatus={invoiceStatus}
        campaignActive={campaign.status === "active"}
      />
    </div>
  );
}

function DetailGrid({
  brandName,
  name,
  brief,
  referenceId,
}: {
  brandName: string;
  name: string;
  brief: string | null;
  referenceId: string | null;
}) {
  return (
    <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
      <PreviewField label="Brand" value={brandName} />
      <PreviewField label="Campaign name" value={name} />
      <PreviewField
        label="Reference ID"
        value={referenceId || "—"}
        className="font-mono"
      />
      <PreviewField
        label="Brief"
        value={brief || "—"}
        className="sm:col-span-2 whitespace-pre-wrap"
      />
    </dl>
  );
}

function PreviewField({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </dt>
      <dd className={`mt-1 text-sm ${className ?? ""}`}>{value}</dd>
    </div>
  );
}

function LineItemsList({
  rows,
  campaignCurrency,
  platformFeeAmountCents,
  payoutByLineItemId,
  invoiceStatus,
  campaignActive,
}: {
  rows: LineItemPreviewRow[];
  campaignCurrency: string;
  platformFeeAmountCents: number;
  payoutByLineItemId: Map<string, EnrichedPayout>;
  invoiceStatus: string | null;
  campaignActive: boolean;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-lg border py-6 text-center text-sm text-muted-foreground">
        No line items.
      </div>
    );
  }

  const subtotalCents = rows.reduce((sum, r) => sum + r.amountCents, 0);
  const totalCents = subtotalCents + platformFeeAmountCents;
  const showPlatformFee = platformFeeAmountCents > 0;

  return (
    <div className="space-y-4">
      <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        Line items
      </div>
      <div className="overflow-hidden rounded-lg border">
        <ul className="divide-y">
          {rows.map((row) => {
            const sameCurrency = row.creator.currency === campaignCurrency;
            const payout = payoutByLineItemId.get(row.id);
            return (
              <li key={row.id} className="px-5 py-4">
                <div className="flex items-start gap-4">
                  <div className="min-w-0 flex-1 space-y-3">
                    <div className="space-y-1">
                      <div className="truncate text-sm font-medium">
                        {row.creator.name}
                      </div>
                      {row.description && (
                        <div className="text-sm text-muted-foreground">
                          {row.description}
                        </div>
                      )}
                      <Badge variant="secondary">
                        {row.payoutMode === "auto"
                          ? "Auto payout"
                          : "Manual payout"}
                      </Badge>
                    </div>
                    {row.deliverable ? (
                      <DeliverableBlock
                        deliverableId={row.deliverable.id}
                        status={row.deliverable.status}
                        brief={row.deliverable.description}
                        creatorName={row.creator.name}
                        amountFormatted={formatCurrency(
                          row.amountCents,
                          campaignCurrency,
                        )}
                        payoutMode={row.payoutMode}
                        invoicePaid={invoiceStatus === "paid"}
                        released={Boolean(payout?.stripeTransferId)}
                        campaignActive={campaignActive}
                      />
                    ) : null}
                    {payout && (
                      <PayoutBadges
                        payout={payout}
                        amountCents={row.amountCents}
                        campaignCurrency={campaignCurrency}
                        invoiceStatus={invoiceStatus}
                      />
                    )}
                  </div>
                  <div className="flex flex-col items-end">
                    <div className="font-mono text-sm tabular-nums">
                      {formatCurrency(row.amountCents, campaignCurrency)}
                    </div>
                    {!sameCurrency && row.estimatedAmountCents !== null && (
                      <div className="font-mono text-xs tabular-nums text-muted-foreground">
                        ≈{" "}
                        {formatCurrency(
                          row.estimatedAmountCents,
                          row.creator.currency,
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <dl className="border-t bg-muted/30 px-5 py-4 text-sm">
          <SummaryRow
            label="Subtotal"
            value={formatCurrency(subtotalCents, campaignCurrency)}
          />
          {showPlatformFee && (
            <SummaryRow
              label="Platform fee"
              value={formatCurrency(platformFeeAmountCents, campaignCurrency)}
            />
          )}
          <div className="mt-3 border-t pt-3">
            <SummaryRow
              label="Total"
              value={formatCurrency(totalCents, campaignCurrency)}
              emphasis
            />
          </div>
        </dl>
      </div>
    </div>
  );
}

function PayoutBadges({
  payout,
  amountCents,
  campaignCurrency,
  invoiceStatus,
}: {
  payout: EnrichedPayout;
  amountCents: number;
  campaignCurrency: string;
  invoiceStatus: string | null;
}) {
  const amountFormatted = formatCurrency(amountCents, campaignCurrency);

  const gate = releasablePayoutGate({
    payout: { stripeTransferId: payout.stripeTransferId },
    invoice: invoiceStatus ? { stripeInvoiceStatus: invoiceStatus } : null,
    deliverable: payout.lineItem?.deliverable ?? null,
    lineItem: { amount: amountCents },
  });

  const payoutBadge = payout.transfer ? (
    <PayoutLinkBadge
      variant="success"
      href={`https://dashboard.stripe.com/transfers/${payout.transfer.id}`}
    >
      Payout released
    </PayoutLinkBadge>
  ) : gate.eligible ? (
    <ReleaseSinglePayoutButton
      payoutId={payout.id}
      creatorName={payout.creator.name}
      amountFormatted={amountFormatted}
      variant="plain"
    />
  ) : (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-block">
          <ReleaseSinglePayoutButton
            payoutId={payout.id}
            creatorName={payout.creator.name}
            amountFormatted={amountFormatted}
            variant="plain"
            disabled
          />
        </span>
      </TooltipTrigger>
      <TooltipContent>{gate.reason}</TooltipContent>
    </Tooltip>
  );

  const selfBilledBadge =
    payout.selfBillingStatus === "issued" &&
    payout.selfBilledInvoice?.hostedUrl ? (
      <PayoutLinkBadge
        variant="success"
        href={payout.selfBilledInvoice.hostedUrl}
      >
        Self-billed invoice
      </PayoutLinkBadge>
    ) : payout.selfBillingStatus === "failed" ? (
      <span className="inline-flex items-center gap-2">
        <Badge variant="destructive-filled">Self-billed failed</Badge>
        <RetrySelfBilledInvoiceButton payoutId={payout.id} />
      </span>
    ) : (
      <Badge variant="secondary">Self-billed pending</Badge>
    );

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
      {payoutBadge}
      {selfBilledBadge}
    </div>
  );
}

function PayoutLinkBadge({
  variant,
  href,
  children,
}: {
  variant: "success";
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Badge variant={variant} asChild>
      <Link href={href} target="_blank" rel="noreferrer">
        {children}
        <ArrowUpRight className="opacity-60" />
      </Link>
    </Badge>
  );
}

function SummaryRow({
  label,
  value,
  emphasis,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div
      className={`flex items-baseline justify-between ${
        emphasis ? "text-base font-semibold" : "text-muted-foreground"
      } ${emphasis ? "" : "py-0.5"}`}
    >
      <dt>{label}</dt>
      <dd className="font-mono tabular-nums">{value}</dd>
    </div>
  );
}
