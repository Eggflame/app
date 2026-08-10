"use client";

// PROTOTYPE (throwaway): E4 "Expanding cards" won round two and is the
// reference point for the campaign detail split, rendered via ?variant=e4
// on /admin/campaigns/[id]. Owns the proto state so the money strip and
// next-up footer react to card actions. Delete this folder after the
// design settles.

import { Check, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CampaignStatus } from "@/features/campaigns/status";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ActivityLog } from "../activity-log";
import { deriveNextAction } from "../derive-next-action";
import { MoneyStrip } from "../money-strip";
import type { ActivityEvent, InvoiceSummary, SettlementRow } from "../types";
import {
  BriefBlock,
  buildProtoRows,
  NotesBlock,
  type ProtoRow,
  useProtoState,
} from "./proto-shared";
import { VariantE4 } from "./variant-e4";

export type ProtoVariant = "e4";

export function PrototypeSplit({
  rows,
  currency,
  platformFeeAmount,
  invoice,
  campaignStatus,
  brief,
  internalNotes,
  events,
}: {
  rows: SettlementRow[];
  currency: string;
  platformFeeAmount: number;
  invoice: InvoiceSummary | null;
  campaignStatus: CampaignStatus;
  brief: string | null;
  internalNotes: string | null;
  events: ActivityEvent[];
}) {
  const state = useProtoState(buildProtoRows(rows));
  const subtotal = state.rows.reduce((sum, row) => sum + row.amountCents, 0);
  const invoiceTotal = subtotal + platformFeeAmount;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <BriefBlock brief={brief} />
        <NotesBlock internalNotes={internalNotes} />
      </div>
      <MoneyStrip
        rows={state.rows}
        subtotal={subtotal}
        currency={currency}
        platformFeeAmount={platformFeeAmount}
        invoice={invoice}
        invoiceTotal={invoiceTotal}
        campaignStatus={campaignStatus}
        footer={
          <ProtoNextUp
            rows={state.rows}
            currency={currency}
            invoice={invoice}
            campaignStatus={campaignStatus}
            onApproveMany={state.approveMany}
            onReleaseMany={state.releaseMany}
            onRetry={state.retrySelfBilling}
          />
        }
      />
      <VariantE4
        rows={state.rows}
        currency={currency}
        onApprove={state.approve}
        onUndo={state.unapprove}
        onRelease={state.releasePayout}
        onRetry={state.retrySelfBilling}
      />
      <ActivityLog events={events} />
    </div>
  );
}

type Tone = "action" | "error" | "waiting" | "success";

const toneDot: Record<Tone, string> = {
  action: "bg-primary",
  error: "bg-destructive",
  waiting: "bg-muted-foreground/40",
  success: "bg-success",
};

function ProtoNextUp({
  rows,
  currency,
  invoice,
  campaignStatus,
  onApproveMany,
  onReleaseMany,
  onRetry,
}: {
  rows: ProtoRow[];
  currency: string;
  invoice: InvoiceSummary | null;
  campaignStatus: CampaignStatus;
  onApproveMany: (deliverableIds: string[]) => void;
  onReleaseMany: (payoutIds: string[]) => void;
  onRetry: (payoutId: string) => void;
}) {
  const derived = deriveNextAction({ campaignStatus, invoice, rows });
  const pendingDeliverableIds = rows.flatMap((row) =>
    row.deliverable?.status === "pending" ? [row.deliverable.id] : [],
  );
  const action =
    pendingDeliverableIds.length > 0 &&
    (derived.kind === "self-billed-failed" ||
      derived.kind === "release-payouts")
      ? {
          kind: "approve-deliverables" as const,
          deliverableIds: pendingDeliverableIds,
          awaitingPayment: invoice?.stripeInvoiceStatus !== "paid",
        }
      : derived;

  let tone: Tone;
  let eyebrow: string;
  let title: string;
  let description: string | null = null;
  let cta: React.ReactNode = null;

  switch (action.kind) {
    case "self-billed-failed":
      tone = "error";
      eyebrow = "Action needed";
      title = `${action.creatorName}'s self-billed invoice failed`;
      description =
        "The payout transferred, but the self-billed invoice couldn't be generated.";
      cta = (
        <Button
          variant="outline"
          size="sm"
          onClick={() => onRetry(action.payoutId)}
        >
          <RotateCcw className="size-3.5" />
          Retry invoice
        </Button>
      );
      break;
    case "release-payouts": {
      const sumLabel = formatCurrency(action.sumCents, currency);
      tone = "action";
      eyebrow = "Next up";
      title = `Release ${action.payoutIds.length} payout${action.payoutIds.length === 1 ? "" : "s"} · ${sumLabel}`;
      description =
        "Deliverables approved and the invoice is paid. Ready to transfer.";
      cta = (
        <Button size="sm" onClick={() => onReleaseMany(action.payoutIds)}>
          <Send className="size-3.5" />
          Release {sumLabel}
        </Button>
      );
      break;
    }
    case "approve-deliverables":
      tone = "action";
      eyebrow = "Next up";
      title = `Approve ${action.deliverableIds.length} deliverable${action.deliverableIds.length === 1 ? "" : "s"}`;
      description = action.awaitingPayment
        ? "Sign-off runs independently of payment. The invoice hasn't been paid yet."
        : "The invoice is paid, so approving auto-payout creators releases their transfer immediately.";
      cta = (
        <Button
          variant="outline"
          size="sm"
          onClick={() => onApproveMany(action.deliverableIds)}
        >
          <Check className="size-3.5" />
          Approve all
        </Button>
      );
      break;
    case "waiting-on-payment":
      tone = "waiting";
      eyebrow = "Waiting on payment";
      title = "Waiting on the brand";
      description = "Invoice sent. Everything else is ready.";
      break;
    case "settled":
      tone = "success";
      eyebrow = "Settled";
      title = "Fully settled";
      description =
        action.pendingSelfBilled > 0
          ? `${action.pendingSelfBilled} self-billed invoice${action.pendingSelfBilled === 1 ? "" : "s"} pending.`
          : null;
      break;
    default:
      return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t bg-muted/20 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "flex items-center gap-2 text-xs",
            tone === "error" ? "text-destructive" : "text-muted-foreground",
          )}
        >
          <span className={cn("size-1.5 rounded-full", toneDot[tone])} />
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em]">
            {eyebrow}
          </span>
          <span className="text-sm font-medium text-foreground">{title}</span>
        </p>
        {description && (
          <p className="mt-0.5 pl-3.5 text-[13px] text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {cta && <div className="shrink-0">{cta}</div>}
    </div>
  );
}
