import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { LineItemPreviewRow } from "@/features/campaigns/components/admin/campaign-line-items-table";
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
        campaignStatus={campaign.status}
        platformFeeAmountCents={campaign.platformFeeAmount}
        payoutByLineItemId={payoutByLineItemId}
        invoiceStatus={invoiceStatus}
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
  campaignStatus,
  platformFeeAmountCents,
  payoutByLineItemId,
  invoiceStatus,
}: {
  rows: LineItemPreviewRow[];
  campaignCurrency: string;
  campaignStatus: string;
  platformFeeAmountCents: number;
  payoutByLineItemId: Map<string, EnrichedPayout>;
  invoiceStatus: string | null;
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

  return (
    <div className="space-y-4">
      <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        Line items
      </div>
      <ul className="divide-y rounded-lg border">
        {rows.map((row) => {
          const sameCurrency = row.creator.currency === campaignCurrency;
          const payout = payoutByLineItemId.get(row.id);
          return (
            <li key={row.id} className="px-5 py-4">
              <div className="flex items-start gap-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="truncate text-sm font-medium">
                    {row.creator.name}
                  </div>
                  {row.description && (
                    <div className="text-sm text-muted-foreground">
                      {row.description}
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <div className="font-mono text-sm tabular-nums">
                    {formatCurrency(row.amountCents, campaignCurrency)}
                  </div>
                  {!sameCurrency && row.estimatedAmountCents !== null && (
                    <div className="mt-0.5 font-mono text-xs tabular-nums text-muted-foreground">
                      ≈{" "}
                      {formatCurrency(
                        row.estimatedAmountCents,
                        row.creator.currency,
                      )}
                    </div>
                  )}
                </div>
              </div>
              {payout && (
                <PayoutStrip
                  payout={payout}
                  amountCents={row.amountCents}
                  campaignCurrency={campaignCurrency}
                  campaignStatus={campaignStatus}
                  invoiceStatus={invoiceStatus}
                />
              )}
            </li>
          );
        })}
      </ul>
      <dl className="space-y-1.5 px-1 text-sm">
        <SummaryRow
          label="Subtotal"
          value={formatCurrency(subtotalCents, campaignCurrency)}
        />
        <SummaryRow
          label="Platform fee"
          value={formatCurrency(platformFeeAmountCents, campaignCurrency)}
        />
        <SummaryRow
          label="Total"
          value={formatCurrency(totalCents, campaignCurrency)}
          emphasis
        />
      </dl>
    </div>
  );
}

function PayoutStrip({
  payout,
  amountCents,
  campaignCurrency,
  campaignStatus,
  invoiceStatus,
}: {
  payout: EnrichedPayout;
  amountCents: number;
  campaignCurrency: string;
  campaignStatus: string;
  invoiceStatus: string | null;
}) {
  const amountFormatted = formatCurrency(amountCents, campaignCurrency);
  const isCompleted = campaignStatus === "completed";

  const gate = releasablePayoutGate({
    payout: { stripeTransferId: payout.stripeTransferId },
    invoice: invoiceStatus ? { stripeInvoiceStatus: invoiceStatus } : null,
    campaign: { status: campaignStatus },
    lineItem: { amount: amountCents },
  });

  const payoutNode = payout.transfer ? (
    <SubtleLink
      href={`https://dashboard.stripe.com/transfers/${payout.transfer.id}`}
    >
      Payout released
    </SubtleLink>
  ) : isCompleted ? (
    gate.eligible ? (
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
    )
  ) : (
    <span>Payout pending</span>
  );

  const selfBilledNode =
    payout.selfBillingStatus === "issued" &&
    payout.selfBilledInvoice?.hostedUrl ? (
      <SubtleLink href={payout.selfBilledInvoice.hostedUrl}>
        Self-billed invoice
      </SubtleLink>
    ) : payout.selfBillingStatus === "failed" ? (
      <span className="inline-flex items-center gap-2 text-destructive">
        Self-billed failed
        <RetrySelfBilledInvoiceButton payoutId={payout.id} />
      </span>
    ) : (
      <span>Self-billed pending</span>
    );

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      {payoutNode}
      <span aria-hidden className="text-muted-foreground/40">
        ·
      </span>
      {selfBilledNode}
    </div>
  );
}

function SubtleLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      target="_blank"
      rel="noreferrer"
      className="group/link inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
    >
      {children}
      <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover/link:opacity-100" />
    </Link>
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
        emphasis ? "font-semibold" : "text-muted-foreground"
      }`}
    >
      <dt>{label}</dt>
      <dd className="font-mono tabular-nums">{value}</dd>
    </div>
  );
}
