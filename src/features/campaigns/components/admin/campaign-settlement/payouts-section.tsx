import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { LineItemPreviewRow } from "@/features/campaigns/components/admin/campaign-line-items-table";
import type { EnrichedPayout } from "@/features/payouts/db";
import { releasablePayoutGate } from "@/features/payouts/eligibility";
import { RetrySelfBilledInvoiceButton } from "@/features/self-billed-invoices/components/admin/retry-button";
import { formatCurrency } from "@/lib/format";
import { ReleaseAllPayoutsButton } from "./bulk-actions";
import { SectionLabel } from "./section-label";

type Item = {
  id: string;
  description: string;
  amountCents: number;
  estimatedCents: number | null;
  payout: EnrichedPayout | undefined;
  payoutMode: "auto" | "manual";
};

type CreatorGroup = {
  creatorId: string;
  name: string;
  handle: string | null;
  creatorCurrency: string;
  items: Item[];
};

function groupByCreator(
  rows: LineItemPreviewRow[],
  payouts: EnrichedPayout[],
): CreatorGroup[] {
  const payoutByLineItem = new Map<string, EnrichedPayout>();
  for (const p of payouts) {
    if (p.lineItem?.id) payoutByLineItem.set(p.lineItem.id, p);
  }

  const groups = new Map<string, CreatorGroup>();
  for (const row of rows) {
    const payout = payoutByLineItem.get(row.id);
    const creatorId = payout?.creator.id ?? row.creator.name;
    const existing = groups.get(creatorId);
    const item: Item = {
      id: row.id,
      description: row.description,
      amountCents: row.amountCents,
      estimatedCents: row.estimatedAmountCents,
      payout,
      payoutMode: row.payoutMode,
    };
    if (existing) {
      existing.items.push(item);
    } else {
      groups.set(creatorId, {
        creatorId,
        name: payout?.creator.name ?? row.creator.name,
        handle: row.creator.primaryChannel?.handle ?? null,
        creatorCurrency: row.creator.currency,
        items: [item],
      });
    }
  }
  return Array.from(groups.values());
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

export function PayoutsSection({
  rows,
  payouts,
  campaignCurrency,
  invoiceStatus,
}: {
  rows: LineItemPreviewRow[];
  payouts: EnrichedPayout[];
  campaignCurrency: string;
  invoiceStatus: string | null;
}) {
  const groups = groupByCreator(rows, payouts);
  const totalCents = rows.reduce((sum, r) => sum + r.amountCents, 0);

  if (groups.length === 0) return null;

  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <SectionLabel>Money out · creator payouts</SectionLabel>
        <span className="text-xs text-muted-foreground">
          {groups.length} creator{groups.length === 1 ? "" : "s"} ·{" "}
          {formatCurrency(totalCents, campaignCurrency)} total
        </span>
      </div>

      <ul className="mt-3 divide-y rounded-xl border">
        {groups.map((group) => (
          <PayoutRow
            key={group.creatorId}
            group={group}
            campaignCurrency={campaignCurrency}
            invoiceStatus={invoiceStatus}
          />
        ))}
      </ul>
    </section>
  );
}

function PayoutRow({
  group,
  campaignCurrency,
  invoiceStatus,
}: {
  group: CreatorGroup;
  campaignCurrency: string;
  invoiceStatus: string | null;
}) {
  const originalTotal = group.items.reduce((sum, i) => sum + i.amountCents, 0);
  const sameCurrency = group.creatorCurrency === campaignCurrency;

  // Converted total: authoritative transfer amount once released, estimate
  // otherwise. Null out the conversion if any component lacks an estimate.
  let convertedTotal: number | null = 0;
  for (const item of group.items) {
    if (item.payout?.transfer) {
      convertedTotal += item.payout.transfer.amount;
    } else if (item.estimatedCents !== null) {
      convertedTotal += item.estimatedCents;
    } else {
      convertedTotal = null;
      break;
    }
  }
  const showConverted = !sameCurrency && convertedTotal !== null;

  const allReleased = group.items.every((i) => i.payout?.transfer);
  const payoutMode = group.items[0]?.payoutMode ?? "manual";

  const eligibleIds = group.items
    .filter((i) => {
      if (!i.payout || i.payout.transfer) return false;
      const gate = releasablePayoutGate({
        payout: { stripeTransferId: i.payout.stripeTransferId },
        invoice: invoiceStatus ? { stripeInvoiceStatus: invoiceStatus } : null,
        deliverable: i.payout.lineItem?.deliverable ?? null,
        lineItem: { amount: i.amountCents },
      });
      return gate.eligible;
    })
    .map((i) => i.payout?.id)
    .filter((id): id is string => Boolean(id));

  const blockedReason = (() => {
    const pending = group.items.find((i) => i.payout && !i.payout.transfer);
    if (!pending?.payout) return null;
    const gate = releasablePayoutGate({
      payout: { stripeTransferId: pending.payout.stripeTransferId },
      invoice: invoiceStatus ? { stripeInvoiceStatus: invoiceStatus } : null,
      deliverable: pending.payout.lineItem?.deliverable ?? null,
      lineItem: { amount: pending.amountCents },
    });
    return gate.eligible ? null : gate.reason;
  })();

  const failedPayout = group.items.find(
    (i) => i.payout?.selfBillingStatus === "failed",
  )?.payout;
  const issuedPayout = group.items.find(
    (i) =>
      i.payout?.selfBillingStatus === "issued" &&
      i.payout.selfBilledInvoice?.hostedUrl,
  )?.payout;

  const convertedLabel = showConverted
    ? formatCurrency(convertedTotal as number, group.creatorCurrency)
    : formatCurrency(originalTotal, campaignCurrency);

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary ring-1 ring-primary/15">
        {initials(group.name)}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium">{group.name}</p>
          {allReleased ? (
            <Badge variant="success">Released</Badge>
          ) : (
            <Badge variant="secondary">Pending</Badge>
          )}
        </div>
        <p className="truncate text-xs text-muted-foreground">
          {group.handle ? `${group.handle} · ` : ""}
          {payoutMode === "auto" ? "Automatic" : "Manual"} payout
          {" · "}
          {failedPayout ? (
            <span className="text-destructive">Self-billing failed</span>
          ) : issuedPayout?.selfBilledInvoice?.hostedUrl ? (
            <Link
              href={issuedPayout.selfBilledInvoice.hostedUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 underline-offset-4 hover:text-foreground hover:underline"
            >
              Self-billed
              <ArrowUpRight className="size-3" />
            </Link>
          ) : (
            "Self-billed pending"
          )}
        </p>
      </div>

      <div className="shrink-0 text-right">
        <div className="font-mono text-sm font-semibold tabular-nums">
          {convertedLabel}
        </div>
        {showConverted && (
          <p className="text-xs text-muted-foreground">
            {formatCurrency(originalTotal, campaignCurrency)}
            <span className="mx-1">·</span>1 {campaignCurrency} ={" "}
            {((convertedTotal as number) / originalTotal).toFixed(4)}{" "}
            {group.creatorCurrency}
          </p>
        )}
      </div>

      {!allReleased && eligibleIds.length > 0 ? (
        <ReleaseAllPayoutsButton
          payoutIds={eligibleIds}
          amountLabel={convertedLabel}
          variant="outline"
        />
      ) : failedPayout ? (
        <RetrySelfBilledInvoiceButton payoutId={failedPayout.id} />
      ) : !allReleased && blockedReason ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="cursor-help text-xs text-muted-foreground underline decoration-dotted underline-offset-4"
            >
              Not releasable
            </button>
          </TooltipTrigger>
          <TooltipContent>{blockedReason}</TooltipContent>
        </Tooltip>
      ) : null}
    </li>
  );
}
