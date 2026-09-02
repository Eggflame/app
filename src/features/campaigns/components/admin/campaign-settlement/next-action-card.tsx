"use client";

import { ArrowUpRight, Check, Loader2, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  adminDeleteCampaignAction,
  adminTransitionCampaignStatusAction,
} from "@/features/campaigns/actions";
import { adminRetryCampaignInvoiceAction } from "@/features/invoices/actions";
import { RetrySelfBilledInvoiceButton } from "@/features/self-billed-invoices/components/admin/retry-button";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useBulkSettlement } from "./bulk-settlement-provider";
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
  /** The invoice a void-revert left behind, so a re-drafted campaign explains itself. */
  voidedInvoice?: { id: string; number: string | null } | null;
  embedded?: boolean;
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
  voidedInvoice = null,
  embedded = false,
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
    voidedInvoice,
  });

  if (embedded) {
    return (
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t bg-muted/20 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "flex items-center gap-2 text-xs",
              content.tone === "error"
                ? "text-destructive"
                : "text-muted-foreground",
            )}
          >
            <span
              className={cn("size-1.5 rounded-full", toneDot[content.tone])}
            />
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em]">
              {content.eyebrow}
            </span>
            <span className="text-sm font-medium text-foreground">
              {content.title}
            </span>
          </p>
          {content.description && (
            <p className="mt-0.5 pl-3.5 text-[13px] text-muted-foreground">
              {content.description}
            </p>
          )}
        </div>
        {content.cta && <div className="shrink-0">{content.cta}</div>}
      </div>
    );
  }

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
  voidedInvoice: { id: string; number: string | null } | null;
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
    voidedInvoice,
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
          <>
            {`Creates and sends a ${formatCurrency(invoiceTotal, currency)} invoice to ${brandName} and seeds ${rowCount} payout${rowCount === 1 ? "" : "s"}.`}
            {voidedInvoice && (
              <>
                {" "}
                <Link
                  href={`/admin/invoices/${voidedInvoice.id}`}
                  className="underline underline-offset-4 hover:text-foreground"
                >
                  {voidedInvoice.number
                    ? `Invoice ${voidedInvoice.number}`
                    : "The previous invoice"}
                </Link>{" "}
                was voided.
              </>
            )}
          </>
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
        cta: (
          <RetrySelfBilledInvoiceButton
            payoutId={action.payoutId}
            label="Retry invoice"
            size="default"
          />
        ),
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
            autoRelease={action.autoRelease}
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

    case "waiting-on-funds":
      return {
        tone: "waiting",
        eyebrow: "Waiting on Stripe",
        title: action.reason,
        description: `${totalLabel} received. Stripe is still clearing the payment; payouts unlock once it lands.`,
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

  const transition = useAction(adminTransitionCampaignStatusAction, {
    onSuccess: () => toast.success("Campaign activated"),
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
  const pending = transition.isPending;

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
          description={`This creates and sends a ${formatCurrency(invoiceTotal, currency)} Stripe invoice to ${brandName} (${paymentTerms}-day terms) and seeds pending payouts for each creator.`}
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
  const retryInvoice = useAction(adminRetryCampaignInvoiceAction, {
    onSuccess: () => toast.success("Invoice created on Stripe"),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to create invoice"),
  });
  const pending = retryInvoice.isPending;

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

function ReleasePayoutsButton({
  payoutIds,
  creatorNames,
  sumLabel,
}: {
  payoutIds: string[];
  creatorNames: string[];
  sumLabel: string;
}) {
  const { confirmRelease, releasePending } = useBulkSettlement();

  return (
    <Button
      disabled={releasePending}
      onClick={() => confirmRelease({ payoutIds, creatorNames, sumLabel })}
    >
      {releasePending && <Loader2 className="size-4 animate-spin" />}
      Release {sumLabel}
    </Button>
  );
}

function ApproveDeliverablesButton({
  deliverableIds,
  autoRelease,
}: {
  deliverableIds: string[];
  autoRelease: boolean;
}) {
  const { confirmApprove, approvePending } = useBulkSettlement();

  return (
    <Button
      variant="outline"
      disabled={approvePending}
      onClick={() => confirmApprove({ deliverableIds, autoRelease })}
    >
      {approvePending ? (
        <Loader2 className="size-4 animate-spin" />
      ) : (
        <Check className="size-3.5" />
      )}
      Approve all
    </Button>
  );
}
