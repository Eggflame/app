"use client";

import { ArrowUpRight, Check, Loader2, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  adminDeleteCampaignAction,
  adminTransitionCampaignStatusAction,
} from "@/features/campaigns/actions";
import { adminApproveDeliverableAction } from "@/features/deliverables/actions";
import {
  adminFinalizeInvoiceAction,
  adminRetryCampaignInvoiceAction,
} from "@/features/invoices/actions";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions";
import { releasablePayoutGate } from "@/features/payouts/eligibility";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";
import { useRefreshTransition } from "@/hooks/use-refresh-transition";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CampaignSummary, InvoiceSummary, SettlementRow } from "./types";

interface NextActionCardProps {
  campaign: CampaignSummary;
  brandName: string;
  paymentTerms: number;
  invoice: InvoiceSummary;
  invoiceTotal: number;
  rows: SettlementRow[];
}

type Tone = "action" | "error" | "waiting" | "success";

const toneDot: Record<Tone, string> = {
  action: "bg-primary",
  error: "bg-destructive",
  waiting: "bg-muted-foreground/40",
  success: "bg-success",
};

export function NextActionCard(props: NextActionCardProps) {
  const content = useContent(props);
  if (!content) return null;

  return (
    <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em]",
            content.tone === "error"
              ? "text-destructive"
              : "text-muted-foreground",
          )}
        >
          <span
            className={cn("size-1.5 rounded-full", toneDot[content.tone])}
          />
          {content.eyebrow}
        </p>
        <p className="mt-1 text-sm font-medium">{content.title}</p>
        {content.description && (
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {content.description}
          </p>
        )}
      </div>
      {content.cta && <div className="shrink-0">{content.cta}</div>}
    </section>
  );
}

function useContent({
  campaign,
  brandName,
  paymentTerms,
  invoice,
  invoiceTotal,
  rows,
}: NextActionCardProps): {
  tone: Tone;
  eyebrow: string;
  title: string;
  description?: React.ReactNode;
  cta?: React.ReactNode;
} | null {
  const router = useRouter();
  const { refresh, isRefreshing } = useRefreshTransition();
  const [approvingAll, setApprovingAll] = useState(false);

  const transition = useAction(adminTransitionCampaignStatusAction, {
    onSuccess: () => {
      toast.success("Campaign activated");
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to update campaign status"),
  });
  const deleteDraft = useAction(adminDeleteCampaignAction, {
    onSuccess: () => {
      toast.success("Draft campaign deleted");
      router.push("/admin/campaigns");
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to delete campaign"),
  });
  const retryInvoice = useAction(adminRetryCampaignInvoiceAction, {
    onSuccess: () => {
      toast.success("Invoice created on Stripe");
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to create invoice"),
  });
  const finalize = useAction(adminFinalizeInvoiceAction, {
    onSuccess: () => {
      toast.success("Invoice finalized and sent to brand");
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to finalize invoice"),
  });
  const retrySelfBilled = useAction(adminRetrySelfBilledInvoiceAction, {
    onSuccess: () => {
      toast.success("Self-billed invoice issued");
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to retry self-billed invoice"),
  });
  const bulkRelease = useAction(adminBulkReleasePayoutsAction, {
    onSuccess: ({ data }) => {
      if (!data) return;
      if (data.failed.length > 0) {
        toast.warning(
          `Released ${data.succeeded} of ${data.attempted} · ${data.failed.length} failed`,
        );
      } else {
        toast.success(
          `Released ${data.succeeded} payout${data.succeeded === 1 ? "" : "s"}`,
        );
      }
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to release payouts"),
  });
  const approveDeliverable = useAction(adminApproveDeliverableAction);

  const status = campaign.status;
  const currency = campaign.currency;
  const totalLabel = formatCurrency(
    invoiceTotal,
    invoice?.currency ?? currency,
  );
  const subtotal = rows.reduce((sum, r) => sum + r.amountCents, 0);
  const pending = isRefreshing;

  const invoiceStatus = invoice?.stripeInvoiceStatus ?? null;
  const eligibleRows = rows.filter(
    (r) =>
      r.payout &&
      releasablePayoutGate({
        payout: { stripeTransferId: r.payout.transferId },
        invoice: invoiceStatus ? { stripeInvoiceStatus: invoiceStatus } : null,
        deliverable: r.deliverable,
        lineItem: { amount: r.amountCents },
      }).eligible,
  );
  const pendingDeliverables = rows.filter(
    (r) => r.deliverable && r.deliverable.status !== "approved",
  );
  const failedRow = rows.find((r) => r.payout?.selfBilling === "failed");

  const approveAll = async (deliverableIds: string[]) => {
    setApprovingAll(true);
    let ok = 0;
    let failed = 0;
    for (const deliverableId of deliverableIds) {
      const res = await approveDeliverable.executeAsync({ deliverableId });
      if (res?.serverError || res?.validationErrors) failed++;
      else ok++;
    }
    setApprovingAll(false);
    if (failed === 0) {
      toast.success(`Approved ${ok} deliverable${ok === 1 ? "" : "s"}`);
    } else {
      toast.warning(`Approved ${ok}, ${failed} failed`);
    }
    refresh();
  };

  if (status === "cancelled") {
    return {
      tone: "waiting",
      eyebrow: "Cancelled",
      title: "Campaign cancelled",
      description: `${
        invoice?.stripeInvoiceStatus === "void"
          ? "The brand invoice was voided in Stripe"
          : invoice
            ? "The brand invoice was resolved in Stripe"
            : "The draft brand invoice was deleted"
      } · pending creator payouts removed. No further lifecycle actions are available.`,
    };
  }

  if (status === "draft") {
    const disabled = rows.length === 0;
    return {
      tone: "action",
      eyebrow: "Next up",
      title: "Activate this campaign",
      description: disabled ? (
        <span className="text-destructive">
          Add at least one line item first
        </span>
      ) : (
        `Creates a ${formatCurrency(subtotal + campaign.platformFeeAmount, currency)} draft invoice for ${brandName} and seeds ${rows.length} payout${rows.length === 1 ? "" : "s"}.`
      ),
      cta: (
        <div className="flex items-center gap-2">
          <ConfirmDialog
            title="Delete this draft?"
            description="This draft campaign will be permanently deleted. This action cannot be undone."
            confirmLabel="Delete draft"
            variant="destructive"
            onConfirm={() =>
              deleteDraft.execute({
                id: campaign.id,
                brandId: campaign.brandId,
              })
            }
            isPending={deleteDraft.isPending}
            trigger={
              <Button
                variant="ghost"
                className="text-muted-foreground hover:text-destructive"
              >
                Delete draft
              </Button>
            }
          />
          {disabled ? (
            <Button disabled>Activate campaign</Button>
          ) : (
            <ConfirmDialog
              title="Activate campaign?"
              description={`This creates a ${formatCurrency(subtotal + campaign.platformFeeAmount, currency)} draft Stripe invoice for ${brandName} (${paymentTerms}-day terms) and pending payouts for each creator. The invoice stays a draft until you finalize it.`}
              confirmLabel="Activate"
              onConfirm={() =>
                transition.execute({
                  campaignId: campaign.id,
                  newStatus: "active",
                })
              }
              isPending={transition.isPending || pending}
              trigger={
                <Button>
                  {(transition.isPending || pending) && (
                    <Loader2 className="size-4 animate-spin" />
                  )}
                  Activate campaign
                </Button>
              }
            />
          )}
        </div>
      ),
    };
  }

  if (!invoice) {
    return {
      tone: "error",
      eyebrow: "Action needed",
      title: "The Stripe invoice was never created",
      description:
        "Activation succeeded but invoice creation failed. Retry to create the draft invoice.",
      cta: (
        <ConfirmDialog
          title="Retry invoice creation?"
          description="This re-runs the Stripe invoice creation that activation attempted. If a draft invoice already exists on Stripe it will be reused, not duplicated."
          confirmLabel="Retry invoice creation"
          onConfirm={() => retryInvoice.execute({ campaignId: campaign.id })}
          isPending={retryInvoice.isPending || pending}
          trigger={
            <Button variant="outline">
              {retryInvoice.isPending || pending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RotateCcw className="size-3.5" />
              )}
              Retry invoice creation
            </Button>
          }
        />
      ),
    };
  }

  if (invoiceStatus === "uncollectible" || invoiceStatus === "void") {
    return {
      tone: "error",
      eyebrow: "Action needed",
      title: `The invoice is ${invoiceStatus}`,
      description:
        "Payments cannot be collected on this invoice. Resolve it in Stripe to keep settlement moving.",
      cta: (
        <Button variant="outline" asChild>
          <a href={invoice.stripeDashboardUrl} target="_blank" rel="noreferrer">
            Open in Stripe
            <ArrowUpRight className="size-3.5" />
          </a>
        </Button>
      ),
    };
  }

  if (failedRow?.payout) {
    return {
      tone: "error",
      eyebrow: "Action needed",
      title: `${failedRow.creatorName}'s self-billed invoice failed`,
      description:
        "The payout transferred, but the self-billed invoice couldn't be generated.",
      cta: (
        <Button
          variant="outline"
          disabled={retrySelfBilled.isPending || pending}
          onClick={() =>
            failedRow.payout &&
            retrySelfBilled.execute({ payoutId: failedRow.payout.id })
          }
        >
          {retrySelfBilled.isPending || pending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <RotateCcw className="size-3.5" />
          )}
          Retry invoice
        </Button>
      ),
    };
  }

  if (invoiceStatus === "draft") {
    return {
      tone: "action",
      eyebrow: "Next up",
      title: "Finalize & send the invoice",
      description: `${totalLabel} to ${brandName}${
        invoice.stripeInvoiceDueDate
          ? ` · due ${formatDate(invoice.stripeInvoiceDueDate)}`
          : ""
      }. Stripe emails it to the brand.`,
      cta: (
        <ConfirmDialog
          title="Finalize and send this invoice?"
          description="The draft invoice will be finalized on Stripe and emailed to the brand. This cannot be undone."
          confirmLabel="Finalize & send"
          onConfirm={() => finalize.execute({ invoiceId: invoice.id })}
          isPending={finalize.isPending || pending}
          trigger={
            <Button>
              {(finalize.isPending || pending) && (
                <Loader2 className="size-4 animate-spin" />
              )}
              Finalize & send
            </Button>
          }
        />
      ),
    };
  }

  if (eligibleRows.length > 0) {
    const sum = eligibleRows.reduce((acc, r) => acc + r.amountCents, 0);
    const sumLabel = formatCurrency(sum, currency);
    const payoutIds = eligibleRows
      .map((r) => r.payout?.id)
      .filter((id): id is string => Boolean(id));
    return {
      tone: "action",
      eyebrow: "Next up",
      title: `Release ${eligibleRows.length} payout${eligibleRows.length === 1 ? "" : "s"} · ${sumLabel}`,
      description:
        "Deliverables approved and the invoice is paid. Ready to transfer.",
      cta: (
        <ConfirmDialog
          title={`Release ${eligibleRows.length} payout${eligibleRows.length === 1 ? "" : "s"}?`}
          description={`This transfers ${sumLabel} to ${eligibleRows
            .map((r) => r.creatorName)
            .join(", ")} via Stripe. This action cannot be undone.`}
          confirmLabel="Release now"
          onConfirm={() => bulkRelease.execute({ payoutIds })}
          isPending={bulkRelease.isPending || pending}
          trigger={
            <Button disabled={bulkRelease.isPending || pending}>
              {(bulkRelease.isPending || pending) && (
                <Loader2 className="size-4 animate-spin" />
              )}
              Release {sumLabel}
            </Button>
          }
        />
      ),
    };
  }

  if (status === "active" && pendingDeliverables.length > 0) {
    const count = pendingDeliverables.length;
    const awaitingPayment = invoiceStatus !== "paid";
    const deliverableIds = pendingDeliverables
      .map((r) => r.deliverable?.id)
      .filter((id): id is string => Boolean(id));
    return {
      tone: "action",
      eyebrow: "Next up",
      title: `Approve ${count} deliverable${count === 1 ? "" : "s"}`,
      description: awaitingPayment
        ? "Sign-off runs independently of payment. The invoice hasn't been paid yet."
        : "The invoice is paid, so approving auto-payout creators releases their transfer immediately.",
      cta: (
        <ConfirmDialog
          title="Approve all pending deliverables?"
          description={
            awaitingPayment
              ? "This signs off every pending deliverable. You can undo each until its payout transfer fires."
              : "This signs off every pending deliverable. Creators on auto-payout are released immediately, and a fired transfer can't be undone."
          }
          confirmLabel={`Approve ${count}`}
          onConfirm={() => approveAll(deliverableIds)}
          isPending={approvingAll || pending}
          trigger={
            <Button variant="outline">
              {approvingAll || pending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Check className="size-3.5" />
              )}
              Approve all
            </Button>
          }
        />
      ),
    };
  }

  if (invoiceStatus !== "paid") {
    return {
      tone: "waiting",
      eyebrow: "Waiting on payment",
      title: `Waiting on ${brandName}`,
      description: `Invoice sent · ${totalLabel}${
        invoice.stripeInvoiceDueDate
          ? ` due ${formatDate(invoice.stripeInvoiceDueDate)}`
          : ""
      }. Everything else is ready.`,
    };
  }

  const pendingSelfBilled = rows.filter(
    (r) => r.payout?.transferId && r.payout.selfBilling === "pending",
  ).length;
  return {
    tone: "success",
    eyebrow: "Settled",
    title: "Fully settled",
    description: `${totalLabel} collected · ${formatCurrency(subtotal, currency)} paid to ${rows.length} creator${rows.length === 1 ? "" : "s"}${
      pendingSelfBilled > 0
        ? ` · ${pendingSelfBilled} self-billed invoice${pendingSelfBilled === 1 ? "" : "s"} pending`
        : ""
    }.`,
  };
}
