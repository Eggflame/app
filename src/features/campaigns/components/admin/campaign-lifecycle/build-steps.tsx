import type { CampaignStatus } from "@/features/campaigns/status";
import type { EnrichedPayout } from "@/features/payouts/db";
import { formatCurrency, formatDate } from "@/lib/format";
import { ActivateDialog, FinalizeInvoiceButton } from "./lifecycle-actions";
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
}: {
  campaign: CampaignWithRelations;
  invoice: InvoiceSummary;
  payouts: EnrichedPayout[];
  invoicePaid: boolean;
  platformFeeAmount: number;
}): Step[] {
  const status = campaign.status as CampaignStatus;

  const releasedCount = payouts.filter((p) => p.transfer).length;
  const totalPayouts = payouts.length;

  const approvedCount = payouts.filter(
    (p) => p.lineItem?.deliverable?.status === "approved",
  ).length;

  const issuedSelfBilled = payouts.filter(
    (p) => p.selfBillingStatus === "issued",
  ).length;
  const failedSelfBilled = payouts.filter(
    (p) => p.selfBillingStatus === "failed",
  ).length;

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
    issuedSelfBilled,
    failedSelfBilled,
    allSelfBilledIssued: totalPayouts > 0 && issuedSelfBilled === totalPayouts,
  };

  return [
    draftStep(ctx),
    invoiceIssuedStep(ctx),
    activatedStep(ctx),
    invoiceSentStep(ctx),
    invoicePaidStep(ctx),
    approvedStep(ctx),
    payoutsReleasedStep(ctx),
    selfBilledStep(ctx),
  ];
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
  invoice,
  isActivated,
  invoiceBroken,
  invoiceAmount,
}: LifecycleContext): Step {
  const base = { id: "invoice-issued", label: "Invoice issued" };
  if (invoice) {
    return {
      ...base,
      state: invoiceBroken ? "blocked" : "done",
      meta: (
        <span>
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
      state: "blocked",
      meta: (
        <span className="text-warning">
          Stripe invoice never created - retry required
        </span>
      ),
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
      meta: <span>Campaign live, payouts seeded</span>,
    };
  }
  if (campaign.lineItems.length === 0) {
    return {
      ...base,
      state: "blocked",
      meta: (
        <span className="text-warning">Add at least one line item first</span>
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
      state: "blocked",
      meta: (
        <span className="text-warning">
          Invoice is {invoice?.stripeInvoiceStatus}
        </span>
      ),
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
    return {
      ...base,
      state: "blocked",
      meta: <span className="text-warning">Invoice must be created first</span>,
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
  if (invoiceBroken) return { ...base, state: "blocked", meta };
  if (invoiceSent) return { ...base, state: "current", meta };
  return { ...base, state: "pending", meta };
}

function approvedStep({
  totalPayouts,
  approvedCount,
  allDeliverablesApproved,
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
  if (totalPayouts > 0) return { ...base, state: "current", meta };
  return { ...base, state: "pending", meta };
}

function payoutsReleasedStep({
  isCompleted,
  totalPayouts,
  releasedCount,
  allPayoutsReleased,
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
  if (allPayoutsReleased) return { ...base, state: "done", meta };
  if (totalPayouts > 0 && isCompleted)
    return { ...base, state: "current", meta };
  return { ...base, state: "pending", meta };
}

function selfBilledStep({
  totalPayouts,
  issuedSelfBilled,
  failedSelfBilled,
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
  if (failedSelfBilled > 0) return { ...base, state: "blocked", meta };
  if (totalPayouts > 0 && allPayoutsReleased)
    return { ...base, state: "current", meta };
  return { ...base, state: "pending", meta };
}
