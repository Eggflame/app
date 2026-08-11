"use client";

import { Check, FileText, Loader2, RotateCcw, Send } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { CampaignStatus } from "@/features/campaigns/status";
import { adminFinalizeInvoiceAction } from "@/features/invoices/actions";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useBulkSettlement } from "./bulk-settlement-provider";
import { deriveNextAction } from "./derive-next-action";
import { willAutoRelease } from "./derive-row-action";
import type { InvoiceSummary, SettlementRow } from "./types";

type Tone = "action" | "error" | "waiting" | "success";

const toneDot: Record<Tone, string> = {
  action: "bg-primary",
  error: "bg-destructive",
  waiting: "bg-muted-foreground/40",
  success: "bg-success",
};

export function SettlementNextUp({
  rows,
  currency,
  invoice,
  campaignStatus,
}: {
  rows: SettlementRow[];
  currency: string;
  invoice: InvoiceSummary | null;
  campaignStatus: CampaignStatus;
}) {
  const { confirmApprove, approvePending, confirmRelease, releasePending } =
    useBulkSettlement();
  const [finalizeConfirming, setFinalizeConfirming] = useState(false);

  const retry = useAction(adminRetrySelfBilledInvoiceAction, {
    onSuccess: () => toast.success("Self-billed invoice issued"),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to retry self-billed invoice"),
  });
  const finalize = useAction(adminFinalizeInvoiceAction, {
    onSuccess: () => toast.success("Invoice finalized and sent to brand"),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to finalize invoice"),
  });

  const derived = deriveNextAction({ campaignStatus, invoice, rows });

  // Sign-off blocks settlement the longest, so surface remaining approvals
  // ahead of releases and self-billing cleanup.
  const pendingRows = rows.filter(
    (
      row,
    ): row is SettlementRow & {
      deliverable: NonNullable<SettlementRow["deliverable"]>;
    } => row.deliverable != null && row.deliverable.status === "pending",
  );
  const action =
    campaignStatus === "active" &&
    pendingRows.length > 0 &&
    (derived.kind === "self-billed-failed" ||
      derived.kind === "release-payouts")
      ? {
          kind: "approve-deliverables" as const,
          deliverableIds: pendingRows.map((row) => row.deliverable.id),
          awaitingPayment: invoice?.stripeInvoiceStatus !== "paid",
          autoRelease: pendingRows.some(willAutoRelease),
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
          className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
          disabled={retry.isPending}
          onClick={() => retry.execute({ payoutId: action.payoutId })}
        >
          {retry.isPending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <RotateCcw className="size-3.5" />
          )}
          Retry invoice
        </Button>
      );
      break;
    case "finalize-invoice":
      tone = "action";
      eyebrow = "Next up";
      title = "Finalize the invoice";
      description =
        "The draft invoice will be finalized on Stripe and emailed to the brand.";
      cta = (
        <>
          <Button
            variant="outline"
            size="sm"
            disabled={finalize.isPending}
            onClick={() => setFinalizeConfirming(true)}
          >
            {finalize.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <FileText className="size-3.5" />
            )}
            Finalize invoice
          </Button>
          <ConfirmDialog
            open={finalizeConfirming}
            onOpenChange={setFinalizeConfirming}
            title="Finalize and send the invoice?"
            description="The draft invoice will be finalized on Stripe and emailed to the brand. This cannot be undone."
            confirmLabel="Finalize & send"
            onConfirm={() => {
              finalize.execute({ invoiceId: action.invoiceId });
              setFinalizeConfirming(false);
            }}
            isPending={finalize.isPending}
          />
        </>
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
        <Button
          size="sm"
          disabled={releasePending}
          onClick={() =>
            confirmRelease({
              payoutIds: action.payoutIds,
              creatorNames: action.creatorNames,
              sumLabel,
            })
          }
        >
          {releasePending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Send className="size-3.5" />
          )}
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
          disabled={approvePending}
          onClick={() =>
            confirmApprove({
              deliverableIds: action.deliverableIds,
              autoRelease: action.autoRelease,
            })
          }
        >
          {approvePending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Check className="size-3.5" />
          )}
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
    case "cancelled":
      tone = "waiting";
      eyebrow = "Cancelled";
      title = "Campaign cancelled";
      break;
    case "invoice-missing":
      tone = "error";
      eyebrow = "Action needed";
      title = "No invoice exists for this campaign";
      break;
    case "invoice-unresolvable":
      tone = "error";
      eyebrow = "Action needed";
      title = `Invoice is ${invoice?.stripeInvoiceStatus}`;
      description = "The invoice can no longer be collected on Stripe.";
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
