"use client";

import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DateCell } from "@/components/shared/date-cell";
import { IdentityCell } from "@/components/shared/identity-cell";
import { formatMoneyCellText, MoneyCell } from "@/components/shared/money-cell";
import { PLACEHOLDER_GLYPH } from "@/components/shared/placeholder";
import { StateCell } from "@/components/shared/state-cell";
import { statusLabel } from "@/components/shared/status-registry";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  isCampaignLocked,
  lockedReleaseMessage,
} from "@/features/campaigns/lock";
import { PayoutRowMenu } from "@/features/payouts/components/admin/payout-row-menu";
import {
  type PayoutDisplayStatus,
  payoutDisplayStatus,
} from "@/features/payouts/display-status";
import {
  isInvoiceRefundedOrCredited,
  type PayoutEligibility,
  releasablePayoutGate,
} from "@/features/payouts/eligibility";
import { useClientLocale } from "@/hooks/use-client-locale";
import type { Cents } from "@/lib/money";
import type { ColumnDef } from "@/lib/table-features";

// One row per `Payout`. Build from `getAllPayoutsForAdminList` so derived
// fields (feeShareCents/amountCents/invoice) are precomputed at server time.
export type AdminPayoutRow = {
  id: string;
  brand: { id: string; name: string; slug: string };
  creator: { id: string; name: string; slug: string } | null;
  campaign: {
    id: string;
    name: string;
    status: string;
    archivedAt: Date | null;
    currency: string;
    totalCents: Cents;
  };
  lineItemAmountCents: Cents;
  deliverable: { status: string } | null;
  feeShareCents: Cents;
  /** What the brand paid for this payout: line-item + fee share. */
  amountCents: Cents;
  /** What the creator receives: line-item amount (== amountCents - feeShareCents). */
  creatorAmountCents: Cents;
  currency: string;
  /**
   * Second Amount row in the creator's own currency. "estimate" is an FX
   * conversion of the unreleased amount; "actual" is what the transfer really
   * paid out. Null when currencies match or no rate is available.
   */
  creatorCurrencyAmount: {
    cents: Cents;
    currency: string;
    kind: "estimate" | "actual";
  } | null;
  invoice: {
    statusKey: string;
    amountDueCents: Cents;
    amountPaidCents: Cents;
    paidAt: Date | null;
    fundsAvailableAt: Date | null;
    amountRefunded: Cents | null;
    amountCredited: Cents | null;
  } | null;
  payout: {
    stripeTransferId: string | null;
    transferCreatedAt: Date | null;
    transferAmount: Cents | null;
    transferAmountReversed: Cents | null;
  };
  selfBilledInvoice: {
    number: string | null;
    hostedUrl: string | null;
    pdfUrl: string | null;
  } | null;
};

function CreatorCurrencyAmount({
  amount,
}: {
  amount: NonNullable<AdminPayoutRow["creatorCurrencyAmount"]>;
}) {
  const locale = useClientLocale();
  return (
    <div className="text-right font-mono text-muted-foreground text-xs tabular-nums">
      {amount.kind === "estimate" && "≈ "}
      {formatMoneyCellText(amount.cents, amount.currency, locale)}
    </div>
  );
}

function payoutStatusFromRow(row: AdminPayoutRow): PayoutDisplayStatus {
  return payoutDisplayStatus({
    stripeTransferId: row.payout.stripeTransferId,
    invoiceStatus: row.invoice?.statusKey,
    deliverableStatus: row.deliverable?.status,
    invoiceAdjusted: isInvoiceRefundedOrCredited(row.invoice),
    transferAmount: row.payout.transferAmount,
    transferAmountReversed: row.payout.transferAmountReversed,
    campaign: row.campaign,
  });
}

function PayoutState({
  row,
  className,
}: {
  row: AdminPayoutRow;
  className?: string;
}) {
  return (
    <StateCell
      status={payoutStatusFromRow(row)}
      kind="payout"
      className={className}
    >
      {row.payout.transferCreatedAt && (
        <DateCell date={row.payout.transferCreatedAt} />
      )}
    </StateCell>
  );
}

const PAYOUT_STATUS_PRIORITY: Record<PayoutDisplayStatus, number> = {
  blocked: 0,
  pending: 1,
  awaiting_sign_off: 2,
  awaiting_payment: 3,
  archived: 4,
  cancelled: 5,
  released: 6,
  partly_reversed: 7,
  reversed: 8,
};

const PAYOUT_STATUS_OPTIONS = (
  [
    "blocked",
    "pending",
    "awaiting_sign_off",
    "awaiting_payment",
    "archived",
    "cancelled",
    "released",
    "partly_reversed",
    "reversed",
  ] as const
).map((value) => ({ label: statusLabel("payout", value), value }));

/** Exported so the select-all header and bulk-release confirmation share the per-row gate logic. */
export function rowReleasableGate(row: AdminPayoutRow): PayoutEligibility {
  if (isCampaignLocked(row.campaign)) {
    return { eligible: false, reason: lockedReleaseMessage(row.campaign) };
  }
  return releasablePayoutGate({
    payout: { stripeTransferId: row.payout.stripeTransferId },
    invoice: row.invoice
      ? {
          stripeInvoiceStatus: row.invoice.statusKey,
          fundsAvailableAt: row.invoice.fundsAvailableAt,
          amountRefunded: row.invoice.amountRefunded,
          amountCredited: row.invoice.amountCredited,
        }
      : null,
    deliverable: row.deliverable,
    lineItem: { amount: row.lineItemAmountCents },
  });
}

export const columns: ColumnDef<AdminPayoutRow>[] = [
  {
    id: "select",
    // Header checkbox only acts on rows passing `releasablePayoutGate`; ineligible rows stay unselected.
    header: ({ table }) => {
      const visible = table.getRowModel().rows;
      const eligible = visible.filter(
        (r) => rowReleasableGate(r.original).eligible,
      );
      if (eligible.length === 0) {
        return <Checkbox disabled aria-label="No releasable rows" />;
      }
      const selectedEligible = eligible.filter((r) => r.getIsSelected());
      const allSelected = selectedEligible.length === eligible.length;
      const someSelected = selectedEligible.length > 0 && !allSelected;
      return (
        <Checkbox
          checked={allSelected ? true : someSelected ? "indeterminate" : false}
          onCheckedChange={(value) => {
            const shouldSelect = value === true;
            for (const r of eligible) r.toggleSelected(shouldSelect);
          }}
          aria-label="Select all releasable rows"
        />
      );
    },
    cell: ({ row }) => {
      const gate = rowReleasableGate(row.original);
      const checkbox = (
        <Checkbox
          checked={row.getIsSelected()}
          disabled={!gate.eligible}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          aria-label={`Select payout to ${row.original.creator?.name ?? "the creator"} for ${row.original.campaign.name}`}
        />
      );
      if (gate.eligible) return checkbox;
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <span>{checkbox}</span>
          </TooltipTrigger>
          <TooltipContent>{gate.reason}</TooltipContent>
        </Tooltip>
      );
    },
    enableSorting: false,
    enableHiding: false,
    size: 32,
    meta: { hideOnMobile: true },
  },
  {
    id: "creator",
    accessorFn: (row) => `${row.creator?.name ?? ""} ${row.campaign.name}`,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Creator" />
    ),
    cell: ({ row }) => (
      <div>
        <IdentityCell
          primary={row.original.creator?.name ?? PLACEHOLDER_GLYPH}
          secondary={row.original.campaign.name}
        />
        <PayoutState row={row.original} className="mt-1 @min-[40rem]:hidden" />
      </div>
    ),
    meta: {
      label: "Creator",
    },
    enableGlobalFilter: true,
    minSize: 240,
  },
  {
    id: "payoutStatus",
    accessorFn: (row) => payoutStatusFromRow(row),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Status" />
    ),
    cell: ({ row }) => <PayoutState row={row.original} />,
    sortFn: (a, b) => {
      const ap = PAYOUT_STATUS_PRIORITY[payoutStatusFromRow(a.original)];
      const bp = PAYOUT_STATUS_PRIORITY[payoutStatusFromRow(b.original)];
      return ap - bp;
    },
    filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
    meta: {
      hideOnMobile: true,
      label: "Status",
      variant: "multiSelect",
      options: PAYOUT_STATUS_OPTIONS,
    },
    enableColumnFilter: true,
    size: 250,
  },
  {
    id: "releasedAt",
    accessorFn: (row) => row.payout.transferCreatedAt ?? new Date(0),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Released" />
    ),
    cell: ({ row }) => (
      <DateCell date={row.original.payout.transferCreatedAt} />
    ),
    meta: { label: "Released", hideOnMobile: true },
    size: 130,
  },
  {
    id: "creatorAmount",
    accessorFn: (row) => row.creatorAmountCents,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Amount" align="right" />
    ),
    cell: ({ row, table }) => (
      <div>
        <MoneyCell
          amountCents={row.original.creatorAmountCents}
          currency={row.original.currency}
          showCurrencyCode={table.options.meta?.showCurrencyCode}
        />
        {row.original.creatorCurrencyAmount && (
          <CreatorCurrencyAmount amount={row.original.creatorCurrencyAmount} />
        )}
      </div>
    ),
    meta: { label: "Creator amount", mobileSize: 136 },
    size: 140,
  },
  {
    id: "actions",
    cell: ({ row }) => {
      const payout = row.original;
      const sbi = payout.selfBilledInvoice;
      return (
        <PayoutRowMenu
          payoutId={payout.id}
          creatorName={payout.creator?.name ?? "the creator"}
          campaignName={payout.campaign.name}
          amountFormatted={formatMoneyCellText(
            payout.creatorAmountCents,
            payout.currency,
          )}
          selfBilledInvoiceUrl={sbi ? (sbi.hostedUrl ?? sbi.pdfUrl) : null}
          releasable={rowReleasableGate(payout).eligible}
        />
      );
    },
    enableSorting: false,
    enableHiding: false,
    size: 56,
    meta: { hideOnMobile: true },
  },
];

// Kept for backwards compatibility with the legacy data-table import path.
// Will be removed when no consumer references it.
