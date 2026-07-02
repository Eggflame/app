import {
  ApproveAllDeliverablesButton,
  ReleaseAllPayoutsButton,
} from "@/features/campaigns/components/admin/campaign-settlement/bulk-actions";
import type { CampaignStatus } from "@/features/campaigns/status";
import type { EnrichedPayout } from "@/features/payouts/db";
import { releasablePayoutGate } from "@/features/payouts/eligibility";
import { RetrySelfBilledInvoiceButton } from "@/features/self-billed-invoices/components/admin/retry-button";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  ActivateDialog,
  FinalizeInvoiceButton,
  RetryInvoiceButton,
} from "./lifecycle-actions";
import type {
  CampaignWithRelations,
  InvoiceSummary,
  LifecycleContext,
  Step,
} from "./types";

export function buildSteps({
  campaign,
  invoice,
  payouts,
  invoicePaid,
  platformFeeAmount,
  pendingDeliverableIds,
}: {
  campaign: CampaignWithRelations;
  invoice: InvoiceSummary;
  payouts: EnrichedPayout[];
  invoicePaid: boolean;
  platformFeeAmount: number;
  pendingDeliverableIds: string[];
}): { steps: Step[]; ctx: LifecycleContext } {
  const status = campaign.status as CampaignStatus;

  const eligiblePayoutIds = payouts
    .filter(
      (p) =>
        releasablePayoutGate({
          payout: { stripeTransferId: p.stripeTransferId },
          invoice: invoice
            ? { stripeInvoiceStatus: invoice.stripeInvoiceStatus }
            : null,
          deliverable: p.lineItem?.deliverable ?? null,
          lineItem: { amount: p.lineItem?.amount ?? 0 },
        }).eligible,
    )
    .map((p) => p.id);

  const releasedCount = payouts.filter((p) => p.transfer).length;
  const totalPayouts = payouts.length;

  const latestTransferAt = payouts
    .map((p) => p.transfer?.created)
    .filter((d): d is Date => Boolean(d))
    .reduce<Date | null>(
      (latest, d) => (!latest || d > latest ? d : latest),
      null,
    );

  const approvedCount = payouts.filter(
    (p) => p.lineItem?.deliverable?.status === "approved",
  ).length;

  const issuedSelfBilled = payouts.filter(
    (p) => p.selfBillingStatus === "issued",
  ).length;
  const failedSelfBilledPayouts = payouts.filter(
    (p) => p.selfBillingStatus === "failed",
  );
  const failedSelfBilled = failedSelfBilledPayouts.length;

  // Stripe reports `amount_due: 0` on draft invoices until they are finalized,
  // so fall back to the campaign total (line items + platform fee) for display.
  const lineItemsTotal = campaign.lineItems.reduce(
    (sum, li) => sum + li.amount,
    0,
  );
  const campaignTotal = lineItemsTotal + platformFeeAmount;

  const ctx: LifecycleContext = {
    campaign,
    invoice,
    invoicePaid,
    platformFeeAmount,
    isActivated: status !== "draft",
    isCompleted: status === "completed",
    invoiceBroken:
      invoice?.stripeInvoiceStatus === "uncollectible" ||
      invoice?.stripeInvoiceStatus === "void",
    invoiceIsDraft: invoice?.stripeInvoiceStatus === "draft",
    invoiceSent:
      invoice?.stripeInvoiceStatus === "open" ||
      invoice?.stripeInvoiceStatus === "paid",
    invoiceAmount:
      invoice?.stripeInvoiceAmountDue && invoice.stripeInvoiceAmountDue > 0
        ? invoice.stripeInvoiceAmountDue
        : campaignTotal,
    totalPayouts,
    approvedCount,
    allDeliverablesApproved: totalPayouts > 0 && approvedCount === totalPayouts,
    releasedCount,
    allPayoutsReleased: totalPayouts > 0 && releasedCount === totalPayouts,
    latestTransferAt,
    issuedSelfBilled,
    failedSelfBilled,
    failedSelfBilledPayoutId: failedSelfBilledPayouts[0]?.id ?? null,
    allSelfBilledIssued: totalPayouts > 0 && issuedSelfBilled === totalPayouts,
    pendingDeliverableIds,
    eligiblePayoutIds,
  };

  return {
    steps: [
      draftStep(ctx),
      invoiceIssuedStep(ctx),
      activatedStep(ctx),
      invoiceSentStep(ctx),
      invoicePaidStep(ctx),
      approvedStep(ctx),
      payoutsReleasedStep(ctx),
      selfBilledStep(ctx),
    ],
    ctx,
  };
}

function draftStep({ campaign }: LifecycleContext): Step {
  return {
    id: "draft",
    label: "Draft created",
    state: "done",
    meta: <span>{formatDate(campaign.createdAt)}</span>,
  };
}

function invoiceIssuedStep({
  campaign,
  invoice,
  isActivated,
  invoiceAmount,
}: LifecycleContext): Step {
  const base = { id: "invoice-issued", label: "Invoice issued" };
  if (invoice) {
    // Issuing succeeded once the invoice exists; brokenness (void/uncollectible)
    // surfaces as an error on the "sent" step, not retroactively here.
    return {
      ...base,
      state: "done",
      meta: (
        <span>
          {formatDate(invoice.createdAt)}
          <span className="mx-1.5 text-muted-foreground">·</span>
          {formatCurrency(invoiceAmount, invoice.currency)}
          {invoice.stripeInvoiceDueDate && (
            <>
              <span className="mx-1.5 text-muted-foreground">·</span>
              Due {formatDate(invoice.stripeInvoiceDueDate)}
            </>
          )}
        </span>
      ),
      linkHref: invoice.stripeDashboardUrl,
    };
  }
  if (isActivated) {
    return {
      ...base,
      state: "error",
      meta: (
        <span className="text-destructive">
          Stripe invoice never created — retry required
        </span>
      ),
      action: <RetryInvoiceButton campaignId={campaign.id} />,
    };
  }
  return {
    ...base,
    state: "current",
    meta: <span>Created with the campaign as a Stripe draft</span>,
  };
}

function activatedStep({
  campaign,
  isActivated,
  platformFeeAmount,
}: LifecycleContext): Step {
  const base = { id: "activated", label: "Activated" };
  if (isActivated) {
    return {
      ...base,
      state: "done",
      meta: (
        <span>
          {campaign.activatedAt ? (
            <>
              {formatDate(campaign.activatedAt)}
              <span className="mx-1.5 text-muted-foreground">·</span>
            </>
          ) : null}
          Campaign live, payouts seeded
        </span>
      ),
    };
  }
  if (campaign.lineItems.length === 0) {
    return {
      ...base,
      state: "error",
      meta: (
        <span className="text-destructive">
          Add at least one line item first
        </span>
      ),
    };
  }
  return {
    ...base,
    state: "current",
    meta: <span>Ready to activate</span>,
    action: (
      <ActivateDialog
        campaign={campaign}
        platformFeeAmount={platformFeeAmount}
      />
    ),
  };
}

function invoiceSentStep({
  invoice,
  isActivated,
  invoiceBroken,
  invoiceIsDraft,
  invoiceSent,
  invoicePaid,
}: LifecycleContext): Step {
  const base = { id: "invoice-sent", label: "Invoice sent" };
  if (invoiceSent) {
    return {
      ...base,
      state: "done",
      meta: <span>Finalized and emailed to brand</span>,
      linkHref:
        invoice?.stripeInvoiceHostedUrl && !invoicePaid
          ? invoice.stripeInvoiceHostedUrl
          : undefined,
    };
  }
  if (invoiceBroken) {
    return {
      ...base,
      state: "error",
      meta: (
        <span className="text-destructive">
          {invoice?.stripeInvoiceStatus === "void" ? "Voided" : "Uncollectible"}{" "}
          — resolve in Stripe, then resync
        </span>
      ),
      linkHref: invoice?.stripeDashboardUrl,
    };
  }
  if (invoiceIsDraft) {
    return {
      ...base,
      state: "current",
      meta: <span>Finalize the draft and email it to the brand</span>,
      action: invoice ? <FinalizeInvoiceButton invoiceId={invoice.id} /> : null,
    };
  }
  if (isActivated) {
    // Benign cascade: waiting on the "issued" step, not a failure of its own.
    return {
      ...base,
      state: "pending",
      meta: <span>Invoice must be created first</span>,
    };
  }
  return { ...base, state: "pending", meta: <span>Pending activation</span> };
}

function invoicePaidStep({
  invoice,
  invoicePaid,
  invoiceBroken,
  invoiceSent,
}: LifecycleContext): Step {
  if (invoicePaid) {
    return {
      id: "invoice-paid",
      label: "Invoice paid",
      state: "done",
      meta: invoice?.stripeInvoicePaidAt ? (
        <span>Paid {formatDate(invoice.stripeInvoicePaidAt)}</span>
      ) : (
        <span>Paid</span>
      ),
      linkHref: invoice?.stripeInvoiceHostedUrl ?? undefined,
    };
  }
  const base = { id: "invoice-paid", label: "Awaiting payment" };
  const meta = invoiceSent ? (
    <span>Awaiting payment from brand</span>
  ) : invoice ? (
    <span>Invoice not yet sent</span>
  ) : null;
  // Broken invoice is already flagged as an error on the "sent" step; keep this
  // downstream step neutral rather than double-painting the failure.
  if (invoiceBroken) return { ...base, state: "pending", meta };
  if (invoiceSent) return { ...base, state: "current", meta };
  return { ...base, state: "pending", meta };
}

function approvedStep({
  totalPayouts,
  approvedCount,
  allDeliverablesApproved,
  pendingDeliverableIds,
}: LifecycleContext): Step {
  const base = { id: "approved", label: "Deliverables approved" };
  const meta =
    totalPayouts > 0 ? (
      <span>
        {approvedCount} of {totalPayouts} creators
      </span>
    ) : (
      <span>No deliverables yet</span>
    );
  if (allDeliverablesApproved) return { ...base, state: "done", meta };
  // Sign-off is decoupled from payment — actionable as soon as there are
  // deliverables to approve, regardless of whether the invoice is paid.
  if (totalPayouts > 0)
    return {
      ...base,
      state: "current",
      meta,
      action:
        pendingDeliverableIds.length > 0 ? (
          <ApproveAllDeliverablesButton
            deliverableIds={pendingDeliverableIds}
            variant="outline"
            fullWidth
          />
        ) : undefined,
    };
  return { ...base, state: "pending", meta };
}

function payoutsReleasedStep({
  isCompleted,
  totalPayouts,
  releasedCount,
  allPayoutsReleased,
  latestTransferAt,
  eligiblePayoutIds,
}: LifecycleContext): Step {
  const base = { id: "payouts-released", label: "Payouts released" };
  const meta =
    totalPayouts > 0 ? (
      <span>
        {releasedCount} of {totalPayouts} creators
      </span>
    ) : (
      <span>No payouts yet</span>
    );
  if (allPayoutsReleased)
    return {
      ...base,
      state: "done",
      meta: (
        <span>
          {latestTransferAt ? (
            <>
              {formatDate(latestTransferAt)}
              <span className="mx-1.5 text-muted-foreground">·</span>
            </>
          ) : null}
          {releasedCount} of {totalPayouts} creators
        </span>
      ),
    };
  // Actionable the moment any payout clears its gate (approved + invoice paid),
  // not only once the campaign is completed.
  if (eligiblePayoutIds.length > 0)
    return {
      ...base,
      state: "current",
      meta,
      action: (
        <ReleaseAllPayoutsButton
          payoutIds={eligiblePayoutIds}
          variant="outline"
          fullWidth
        />
      ),
    };
  if (totalPayouts > 0 && isCompleted)
    return { ...base, state: "current", meta };
  return { ...base, state: "pending", meta };
}

function selfBilledStep({
  totalPayouts,
  issuedSelfBilled,
  failedSelfBilled,
  failedSelfBilledPayoutId,
  allSelfBilledIssued,
  allPayoutsReleased,
}: LifecycleContext): Step {
  const base = { id: "self-billed", label: "Self-billed invoices issued" };
  const meta =
    totalPayouts > 0 ? (
      <span>
        {issuedSelfBilled} of {totalPayouts} issued
        {failedSelfBilled > 0 && (
          <span className="text-destructive"> · {failedSelfBilled} failed</span>
        )}
      </span>
    ) : null;
  if (allSelfBilledIssued) return { ...base, state: "done", meta };
  if (failedSelfBilled > 0)
    return {
      ...base,
      state: "error",
      meta,
      action: failedSelfBilledPayoutId ? (
        <RetrySelfBilledInvoiceButton payoutId={failedSelfBilledPayoutId} />
      ) : undefined,
    };
  if (totalPayouts > 0 && allPayoutsReleased)
    return { ...base, state: "current", meta };
  return { ...base, state: "pending", meta };
}
