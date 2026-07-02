"use client";

import { ArrowUpRight, Check, Loader2, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  adminDeleteCampaignAction,
  adminTransitionCampaignStatusAction,
} from "@/features/campaigns/actions";
import { adminBulkApproveDeliverablesAction } from "@/features/deliverables/actions";
import {
  adminFinalizeInvoiceAction,
  adminRetryCampaignInvoiceAction,
} from "@/features/invoices/actions";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";
import { useRefreshTransition } from "@/hooks/use-refresh-transition";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deriveNextAction } from "./derive-next-action";
import type { CampaignSummary, InvoiceSummary, SettlementRow } from "./types";

interface NextActionCardProps {
  campaign: CampaignSummary;
  brandName: string;
  paymentTerms: number;
  invoice: InvoiceSummary | null;
  subtotal: number;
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

export function NextActionCard({
  campaign,
  brandName,
  paymentTerms,
  invoice,
  subtotal,
  invoiceTotal,
  rows,
}: NextActionCardProps) {
  const action = deriveNextAction({
    campaignStatus: campaign.status,
    invoice,
    rows,
  });
  const currency = campaign.currency;
  const totalLabel = formatCurrency(
    invoiceTotal,
    invoice?.currency ?? currency,
  );

  const content = renderContent(action, {
    campaign,
    brandName,
    paymentTerms,
    invoice,
    currency,
    totalLabel,
    subtotal,
    invoiceTotal,
    rowCount: rows.length,
  });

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

type Content = {
  tone: Tone;
  eyebrow: string;
  title: string;
  description?: React.ReactNode;
  cta?: React.ReactNode;
};

type RenderContext = {
  campaign: CampaignSummary;
  brandName: string;
  paymentTerms: number;
  invoice: InvoiceSummary | null;
  currency: string;
  totalLabel: string;
  subtotal: number;
  invoiceTotal: number;
  rowCount: number;
};

/** Maps the priority-ladder result from `deriveNextAction` to card copy and its CTA. */
function renderContent(
  action: ReturnType<typeof deriveNextAction>,
  {
    campaign,
    brandName,
    paymentTerms,
    invoice,
    currency,
    totalLabel,
    subtotal,
    invoiceTotal,
    rowCount,
  }: RenderContext,
): Content {
  switch (action.kind) {
    case "cancelled":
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

    case "activate-draft":
      return {
        tone: "action",
        eyebrow: "Next up",
        title: "Activate this campaign",
        description: action.disabled ? (
          <span className="text-destructive">
            Add at least one line item first
          </span>
        ) : (
          `Creates a ${formatCurrency(invoiceTotal, currency)} draft invoice for ${brandName} and seeds ${rowCount} payout${rowCount === 1 ? "" : "s"}.`
        ),
        cta: (
          <DraftCampaignControls
            campaign={campaign}
            brandName={brandName}
            paymentTerms={paymentTerms}
            disabled={action.disabled}
            invoiceTotal={invoiceTotal}
            currency={currency}
          />
        ),
      };

    case "invoice-missing":
      return {
        tone: "error",
        eyebrow: "Action needed",
        title: "The Stripe invoice was never created",
        description:
          "Activation succeeded but invoice creation failed. Retry to create the draft invoice.",
        cta: <RetryInvoiceCreationButton campaignId={campaign.id} />,
      };

    case "invoice-unresolvable":
      return {
        tone: "error",
        eyebrow: "Action needed",
        title: `The invoice is ${invoice?.stripeInvoiceStatus}`,
        description:
          "Payments cannot be collected on this invoice. Resolve it in Stripe to keep settlement moving.",
        cta: (
          <Button variant="outline" asChild>
            <a
              href={invoice?.stripeDashboardUrl}
              target="_blank"
              rel="noreferrer"
            >
              Open in Stripe
              <ArrowUpRight className="size-3.5" />
            </a>
          </Button>
        ),
      };

    case "self-billed-failed":
      return {
        tone: "error",
        eyebrow: "Action needed",
        title: `${action.creatorName}'s self-billed invoice failed`,
        description:
          "The payout transferred, but the self-billed invoice couldn't be generated.",
        cta: <RetrySelfBilledButton payoutId={action.payoutId} />,
      };

    case "finalize-invoice":
      return {
        tone: "action",
        eyebrow: "Next up",
        title: "Finalize & send the invoice",
        description: `${totalLabel} to ${brandName}${
          invoice?.stripeInvoiceDueDate
            ? ` · due ${formatDate(invoice.stripeInvoiceDueDate)}`
            : ""
        }. Stripe emails it to the brand.`,
        cta: <FinalizeInvoiceButton invoiceId={action.invoiceId} />,
      };

    case "release-payouts": {
      const sumLabel = formatCurrency(action.sumCents, currency);
      return {
        tone: "action",
        eyebrow: "Next up",
        title: `Release ${action.payoutIds.length} payout${action.payoutIds.length === 1 ? "" : "s"} · ${sumLabel}`,
        description:
          "Deliverables approved and the invoice is paid. Ready to transfer.",
        cta: (
          <ReleasePayoutsButton
            payoutIds={action.payoutIds}
            creatorNames={action.creatorNames}
            sumLabel={sumLabel}
          />
        ),
      };
    }

    case "approve-deliverables":
      return {
        tone: "action",
        eyebrow: "Next up",
        title: `Approve ${action.deliverableIds.length} deliverable${action.deliverableIds.length === 1 ? "" : "s"}`,
        description: action.awaitingPayment
          ? "Sign-off runs independently of payment. The invoice hasn't been paid yet."
          : "The invoice is paid, so approving auto-payout creators releases their transfer immediately.",
        cta: (
          <ApproveDeliverablesButton
            deliverableIds={action.deliverableIds}
            awaitingPayment={action.awaitingPayment}
          />
        ),
      };

    case "waiting-on-payment":
      return {
        tone: "waiting",
        eyebrow: "Waiting on payment",
        title: `Waiting on ${brandName}`,
        description: `Invoice sent · ${totalLabel}${
          invoice?.stripeInvoiceDueDate
            ? ` due ${formatDate(invoice.stripeInvoiceDueDate)}`
            : ""
        }. Everything else is ready.`,
      };

    case "settled":
      return {
        tone: "success",
        eyebrow: "Settled",
        title: "Fully settled",
        description: `${totalLabel} collected · ${formatCurrency(subtotal, currency)} paid to ${rowCount} creator${rowCount === 1 ? "" : "s"}${
          action.pendingSelfBilled > 0
            ? ` · ${action.pendingSelfBilled} self-billed invoice${action.pendingSelfBilled === 1 ? "" : "s"} pending`
            : ""
        }.`,
      };
  }
}

function DraftCampaignControls({
  campaign,
  brandName,
  paymentTerms,
  disabled,
  invoiceTotal,
  currency,
}: {
  campaign: CampaignSummary;
  brandName: string;
  paymentTerms: number;
  disabled: boolean;
  invoiceTotal: number;
  currency: string;
}) {
  const router = useRouter();
  const { refresh, isRefreshing } = useRefreshTransition();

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
  const pending = transition.isPending || isRefreshing;

  return (
    <div className="flex items-center gap-2">
      <ConfirmDialog
        title="Delete this draft?"
        description="This draft campaign will be permanently deleted. This action cannot be undone."
        confirmLabel="Delete draft"
        variant="destructive"
        onConfirm={() =>
          deleteDraft.execute({ id: campaign.id, brandId: campaign.brandId })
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
          description={`This creates a ${formatCurrency(invoiceTotal, currency)} draft Stripe invoice for ${brandName} (${paymentTerms}-day terms) and pending payouts for each creator. The invoice stays a draft until you finalize it.`}
          confirmLabel="Activate"
          onConfirm={() =>
            transition.execute({
              campaignId: campaign.id,
              newStatus: "active",
            })
          }
          isPending={pending}
          trigger={
            <Button>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Activate campaign
            </Button>
          }
        />
      )}
    </div>
  );
}

function RetryInvoiceCreationButton({ campaignId }: { campaignId: string }) {
  const { refresh, isRefreshing } = useRefreshTransition();
  const retryInvoice = useAction(adminRetryCampaignInvoiceAction, {
    onSuccess: () => {
      toast.success("Invoice created on Stripe");
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to create invoice"),
  });
  const pending = retryInvoice.isPending || isRefreshing;

  return (
    <ConfirmDialog
      title="Retry invoice creation?"
      description="This re-runs the Stripe invoice creation that activation attempted. If a draft invoice already exists on Stripe it will be reused, not duplicated."
      confirmLabel="Retry invoice creation"
      onConfirm={() => retryInvoice.execute({ campaignId })}
      isPending={pending}
      trigger={
        <Button variant="outline">
          {pending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <RotateCcw className="size-3.5" />
          )}
          Retry invoice creation
        </Button>
      }
    />
  );
}

function RetrySelfBilledButton({ payoutId }: { payoutId: string }) {
  const { refresh, isRefreshing } = useRefreshTransition();
  const retrySelfBilled = useAction(adminRetrySelfBilledInvoiceAction, {
    onSuccess: () => {
      toast.success("Self-billed invoice issued");
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to retry self-billed invoice"),
  });
  const pending = retrySelfBilled.isPending || isRefreshing;

  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() => retrySelfBilled.execute({ payoutId })}
    >
      {pending ? (
        <Loader2 className="size-4 animate-spin" />
      ) : (
        <RotateCcw className="size-3.5" />
      )}
      Retry invoice
    </Button>
  );
}

function FinalizeInvoiceButton({ invoiceId }: { invoiceId: string }) {
  const { refresh, isRefreshing } = useRefreshTransition();
  const finalize = useAction(adminFinalizeInvoiceAction, {
    onSuccess: () => {
      toast.success("Invoice finalized and sent to brand");
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to finalize invoice"),
  });
  const pending = finalize.isPending || isRefreshing;

  return (
    <ConfirmDialog
      title="Finalize and send this invoice?"
      description="The draft invoice will be finalized on Stripe and emailed to the brand. This cannot be undone."
      confirmLabel="Finalize & send"
      onConfirm={() => finalize.execute({ invoiceId })}
      isPending={pending}
      trigger={
        <Button>
          {pending && <Loader2 className="size-4 animate-spin" />}
          Finalize & send
        </Button>
      }
    />
  );
}

function ReleasePayoutsButton({
  payoutIds,
  creatorNames,
  sumLabel,
}: {
  payoutIds: string[];
  creatorNames: string[];
  sumLabel: string;
}) {
  const { refresh, isRefreshing } = useRefreshTransition();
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
  const pending = bulkRelease.isPending || isRefreshing;

  return (
    <ConfirmDialog
      title={`Release ${payoutIds.length} payout${payoutIds.length === 1 ? "" : "s"}?`}
      description={`This transfers ${sumLabel} to ${creatorNames.join(", ")} via Stripe. This action cannot be undone.`}
      confirmLabel="Release now"
      onConfirm={() => bulkRelease.execute({ payoutIds })}
      isPending={pending}
      trigger={
        <Button disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          Release {sumLabel}
        </Button>
      }
    />
  );
}

function ApproveDeliverablesButton({
  deliverableIds,
  awaitingPayment,
}: {
  deliverableIds: string[];
  awaitingPayment: boolean;
}) {
  const { refresh, isRefreshing } = useRefreshTransition();
  const bulkApprove = useAction(adminBulkApproveDeliverablesAction, {
    onSuccess: ({ data }) => {
      if (!data) return;
      if (data.failed.length > 0) {
        toast.warning(
          `Approved ${data.succeeded} of ${data.attempted} · ${data.failed.length} failed`,
        );
      } else {
        toast.success(
          `Approved ${data.succeeded} deliverable${data.succeeded === 1 ? "" : "s"}`,
        );
      }
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to approve deliverables"),
  });
  const pending = bulkApprove.isPending || isRefreshing;
  const count = deliverableIds.length;

  return (
    <ConfirmDialog
      title="Approve all pending deliverables?"
      description={
        awaitingPayment
          ? "This signs off every pending deliverable. You can undo each until its payout transfer fires."
          : "This signs off every pending deliverable. Creators on auto-payout are released immediately, and a fired transfer can't be undone."
      }
      confirmLabel={`Approve ${count}`}
      onConfirm={() => bulkApprove.execute({ deliverableIds })}
      isPending={pending}
      trigger={
        <Button variant="outline">
          {pending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Check className="size-3.5" />
          )}
          Approve all
        </Button>
      }
    />
  );
}
