"use client";

import { Check, X } from "lucide-react";
import { SectionLabel } from "@/features/campaigns/components/admin/campaign-settlement/section-label";
import {
  type CampaignStatus,
  getNextStatuses,
} from "@/features/campaigns/status";
import type { Campaign } from "@/generated/prisma/client";
import { formatCurrency, formatDate } from "@/lib/format";
import { buildSteps } from "./build-steps";
import { CancelCampaignButton } from "./lifecycle-actions";
import { Timeline } from "./timeline";
import type {
  CampaignLifecycleProps,
  InvoiceSummary,
  LifecycleContext,
} from "./types";

export { ActivateDialog, CancelCampaignButton } from "./lifecycle-actions";

export function CampaignLifecycle({
  campaign,
  invoice,
  payouts,
  invoicePaid,
  platformFeeAmount,
  pendingDeliverableIds,
}: CampaignLifecycleProps) {
  const status = campaign.status as CampaignStatus;

  if (status === "cancelled") {
    return <CancelledPanel campaign={campaign} invoice={invoice} />;
  }

  const { steps, ctx } = buildSteps({
    campaign,
    invoice,
    payouts,
    invoicePaid,
    platformFeeAmount,
    pendingDeliverableIds,
  });

  const doneCount = steps.filter((s) => s.state === "done").length;
  const allDone = doneCount === steps.length;
  const canCancel = getNextStatuses(status).includes("cancelled");

  return (
    <section className="rounded-xl border bg-card/30 p-5">
      <div className="flex items-center justify-between gap-3">
        <SectionLabel>Settlement progress</SectionLabel>
        <span className="text-xs tabular-nums text-muted-foreground">
          {doneCount} / {steps.length}
        </span>
      </div>
      <div className="mt-2 h-0.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-success transition-[width] duration-500"
          style={{ width: `${(doneCount / steps.length) * 100}%` }}
        />
      </div>

      {allDone && <SettledSummary ctx={ctx} />}

      <div className="mt-5">
        <Timeline steps={steps} />
      </div>
      {canCancel && (
        <div className="mt-5 border-t pt-4">
          <CancelCampaignButton campaign={campaign} />
        </div>
      )}
    </section>
  );
}

function SettledSummary({ ctx }: { ctx: LifecycleContext }) {
  const { campaign, invoice, invoiceAmount, latestTransferAt } = ctx;
  const collectedCurrency = invoice?.currency ?? campaign.currency;
  const paidOut = campaign.lineItems.reduce((sum, li) => sum + li.amount, 0);
  const settledAt = campaign.completedAt ?? latestTransferAt;

  return (
    <div className="mt-4 flex items-start gap-3 rounded-lg border border-success/30 bg-success/5 px-4 py-3">
      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-success/15 text-success ring-1 ring-success/30">
        <Check className="size-3.5" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium">Fully settled</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {formatCurrency(invoiceAmount, collectedCurrency)} collected
          <span className="mx-1.5">·</span>
          {formatCurrency(paidOut, campaign.currency)} to creators
          {settledAt && (
            <>
              <span className="mx-1.5">·</span>
              Settled {formatDate(settledAt)}
            </>
          )}
        </p>
      </div>
    </div>
  );
}

function CancelledPanel({
  campaign,
  invoice,
}: {
  campaign: Campaign;
  invoice: InvoiceSummary;
}) {
  const invoiceLine =
    invoice?.stripeInvoiceStatus === "void"
      ? "Brand invoice voided in Stripe."
      : "Draft brand invoice deleted.";

  return (
    <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-5 py-4">
      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive ring-1 ring-destructive/30">
        <X className="size-3.5" />
      </span>
      <div>
        <p className="text-sm font-medium">Campaign cancelled</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {campaign.name} was cancelled. No further lifecycle actions are
          available.
        </p>
        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
          <li className="flex gap-1.5">
            <span aria-hidden>·</span>
            {invoiceLine}
          </li>
          <li className="flex gap-1.5">
            <span aria-hidden>·</span>
            Pending creator payouts removed.
          </li>
        </ul>
      </div>
    </div>
  );
}
