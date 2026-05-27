"use client";

import { ArrowUpRight, Check, Loader2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { adminTransitionCampaignStatusAction } from "@/features/campaigns/actions";
import {
  type CampaignStatus,
  getNextStatuses,
} from "@/features/campaigns/status";
import { ReleaseSinglePayoutButton } from "@/features/payouts/components/admin/release-single-payout-button";
import type { EnrichedPayout } from "@/features/payouts/db";
import { releasablePayoutGate } from "@/features/payouts/eligibility";
import { RetrySelfBilledInvoiceButton } from "@/features/self-billed-invoices/components/admin/retry-button";
import type { Campaign } from "@/generated/prisma/client";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

function getPayoutStatus(payout: EnrichedPayout, invoicePaid: boolean) {
  if (payout.transfer) return "released";
  if (invoicePaid) return "pending";
  return "awaiting_payment";
}

type BrandRel = {
  paymentTerms: number | null;
  organization: { name: string };
};

type LineItemRel = {
  id: string;
  description: string;
  amount: number;
  creatorId: string;
  creator: { id: string; organization: { name: string } };
};

type InvoiceSummary = {
  stripeInvoiceStatus: string | null;
  stripeInvoicePaidAt: Date | null;
  stripeInvoiceDueDate: Date | null;
  stripeInvoiceAmountDue: number | null;
  stripeInvoiceHostedUrl: string | null;
  currency: string;
  createdAt: Date;
} | null;

interface CampaignLifecycleProps {
  campaign: Campaign & { brand: BrandRel | null; lineItems: LineItemRel[] };
  invoice: InvoiceSummary;
  payouts: EnrichedPayout[];
  invoicePaid: boolean;
  platformFeeAmount: number;
}

type StepState = "done" | "current" | "pending" | "blocked";

interface Step {
  id: string;
  label: string;
  state: StepState;
  meta?: React.ReactNode;
  linkHref?: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
}

export function CampaignLifecycle({
  campaign,
  invoice,
  payouts,
  invoicePaid,
  platformFeeAmount,
}: CampaignLifecycleProps) {
  const status = campaign.status as CampaignStatus;

  if (status === "cancelled") {
    return (
      <SectionShell
        title="Lifecycle"
        description="This campaign has been cancelled."
      >
        <CancelledPanel campaign={campaign} />
      </SectionShell>
    );
  }

  const steps = buildSteps({
    campaign,
    invoice,
    payouts,
    invoicePaid,
    platformFeeAmount,
  });

  return (
    <SectionShell
      title="Lifecycle"
      description="Track this campaign from draft through creator payouts."
    >
      <Timeline steps={steps} />
    </SectionShell>
  );
}

function buildSteps({
  campaign,
  invoice,
  payouts,
  invoicePaid,
  platformFeeAmount,
}: {
  campaign: Campaign & { brand: BrandRel | null; lineItems: LineItemRel[] };
  invoice: InvoiceSummary;
  payouts: EnrichedPayout[];
  invoicePaid: boolean;
  platformFeeAmount: number;
}): Step[] {
  const status = campaign.status as CampaignStatus;
  const isActivated = status !== "draft";
  const isCompleted = status === "completed";

  const releasedCount = payouts.filter((p) => p.transfer).length;
  const totalPayouts = payouts.length;
  const allPayoutsReleased = totalPayouts > 0 && releasedCount === totalPayouts;

  const issuedSelfBilled = payouts.filter(
    (p) => p.selfBillingStatus === "issued",
  ).length;
  const failedSelfBilled = payouts.filter(
    (p) => p.selfBillingStatus === "failed",
  ).length;
  const allSelfBilledIssued =
    totalPayouts > 0 && issuedSelfBilled === totalPayouts;

  const invoiceBroken =
    invoice?.stripeInvoiceStatus === "uncollectible" ||
    invoice?.stripeInvoiceStatus === "void";

  return [
    {
      id: "draft",
      label: "Draft created",
      state: "done",
      meta: <span>{formatDate(campaign.createdAt)}</span>,
    },
    {
      id: "invoice-issued",
      label: "Invoice issued",
      state: invoice
        ? invoiceBroken
          ? "blocked"
          : "done"
        : isActivated
          ? "blocked"
          : "current",
      meta: invoice ? (
        <span>
          {formatCurrency(
            invoice.stripeInvoiceAmountDue ?? 0,
            invoice.currency,
          )}
          {invoice.stripeInvoiceDueDate && (
            <>
              <span className="mx-1.5 text-border">·</span>
              Due {formatDate(invoice.stripeInvoiceDueDate)}
            </>
          )}
          <span className="mx-1.5 text-border">·</span>
          <span className="capitalize">
            Stripe: {invoice.stripeInvoiceStatus?.replace(/_/g, " ") ?? "draft"}
          </span>
        </span>
      ) : isActivated ? (
        <span className="text-warning">
          Stripe invoice never created - retry required
        </span>
      ) : (
        <span>Created with the campaign as a Stripe draft</span>
      ),
      linkHref:
        invoice?.stripeInvoiceHostedUrl && !invoicePaid
          ? invoice.stripeInvoiceHostedUrl
          : undefined,
    },
    {
      id: "activated",
      label: "Activated",
      state: isActivated
        ? "done"
        : campaign.lineItems.length === 0
          ? "blocked"
          : "current",
      meta: isActivated ? (
        <span>Campaign live, invoice sent to brand</span>
      ) : campaign.lineItems.length === 0 ? (
        <span className="text-warning">Add at least one line item first</span>
      ) : (
        <span>Ready to activate</span>
      ),
      action:
        !isActivated && campaign.lineItems.length > 0 ? (
          <ActivateDialog
            campaign={campaign}
            platformFeeAmount={platformFeeAmount}
          />
        ) : null,
    },
    {
      id: "invoice-paid",
      label: "Invoice paid",
      state: invoicePaid
        ? "done"
        : invoiceBroken
          ? "blocked"
          : isActivated
            ? "current"
            : "pending",
      meta: invoicePaid ? (
        invoice?.stripeInvoicePaidAt ? (
          <span>Paid {formatDate(invoice.stripeInvoicePaidAt)}</span>
        ) : (
          <span>Paid</span>
        )
      ) : invoice ? (
        <span className="capitalize">
          Status: {invoice.stripeInvoiceStatus?.replace(/_/g, " ") ?? "unknown"}
        </span>
      ) : null,
      linkHref:
        invoice?.stripeInvoiceHostedUrl && invoicePaid
          ? invoice.stripeInvoiceHostedUrl
          : undefined,
    },
    {
      id: "approved",
      label: "Approved",
      state: isCompleted ? "done" : invoicePaid ? "current" : "pending",
      meta: isCompleted ? (
        <span>Deliverables signed off</span>
      ) : invoicePaid ? (
        <span>Verify deliverables, then approve to release payouts</span>
      ) : (
        <span>Awaiting invoice payment</span>
      ),
      action:
        !isCompleted && invoicePaid ? (
          <ApproveButton campaign={campaign} invoicePaid={invoicePaid} />
        ) : null,
    },
    {
      id: "payouts-released",
      label: "Payouts released",
      state: allPayoutsReleased
        ? "done"
        : totalPayouts === 0
          ? "pending"
          : isCompleted
            ? "current"
            : "pending",
      meta:
        totalPayouts > 0 ? (
          <span>
            {releasedCount} of {totalPayouts} creators
          </span>
        ) : (
          <span>No payouts yet</span>
        ),
      children:
        totalPayouts > 0 ? (
          <PayoutsRows
            payouts={payouts}
            invoice={invoice}
            invoicePaid={invoicePaid}
            campaignStatus={status}
            campaignCurrency={campaign.currency}
          />
        ) : null,
    },
    {
      id: "self-billed",
      label: "Self-billed invoices issued",
      state: allSelfBilledIssued
        ? "done"
        : failedSelfBilled > 0
          ? "blocked"
          : totalPayouts === 0
            ? "pending"
            : allPayoutsReleased
              ? "current"
              : "pending",
      meta:
        totalPayouts > 0 ? (
          <span>
            {issuedSelfBilled} of {totalPayouts} issued
            {failedSelfBilled > 0 && (
              <span className="text-destructive">
                {" "}
                · {failedSelfBilled} failed
              </span>
            )}
          </span>
        ) : null,
      children: totalPayouts > 0 ? <SelfBilledRows payouts={payouts} /> : null,
    },
  ];
}

function Timeline({ steps }: { steps: Step[] }) {
  return (
    <ol className="relative">
      {steps.map((step, idx) => {
        const isLast = idx === steps.length - 1;
        const lineColor = step.state === "done" ? "bg-success/60" : "bg-border";
        return (
          <li
            key={step.id}
            className={cn(
              "relative flex gap-4 pb-6 last:pb-0",
              step.state === "current" &&
                "before:absolute before:-inset-x-3 before:-inset-y-1 before:rounded-lg before:bg-primary/[0.04] before:ring-1 before:ring-primary/15 before:-z-10",
            )}
          >
            {!isLast && (
              <span
                className={cn(
                  "absolute left-[11px] top-6 bottom-0 w-px",
                  lineColor,
                )}
              />
            )}
            <StepMarker state={step.state} index={idx + 1} />
            <div className="min-w-0 flex-1 pt-0.5">
              <StepHeader step={step} />
              {step.action && <div className="mt-2">{step.action}</div>}
              {step.children && <div className="mt-3">{step.children}</div>}
            </div>
            <div className="flex shrink-0 items-center gap-2 pt-0.5">
              <StateChip
                state={step.state}
                hasAction={!!step.action || !!step.linkHref}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function StepHeader({ step }: { step: Step }) {
  const labelClass = cn(
    "text-sm font-medium leading-tight",
    step.state === "current" && "text-foreground",
    step.state === "done" && "text-foreground",
    step.state === "pending" && "text-muted-foreground",
    step.state === "blocked" && "text-foreground",
  );

  if (step.linkHref) {
    return (
      <Link
        href={step.linkHref}
        target="_blank"
        rel="noreferrer"
        className="group/step -mx-2 -my-1 inline-block rounded-md px-2 py-1 transition-colors hover:bg-muted/50"
      >
        <div className="flex items-center gap-2">
          <p className={labelClass}>{step.label}</p>
          <ArrowUpRight className="size-3 text-muted-foreground opacity-0 transition-opacity group-hover/step:opacity-100" />
        </div>
        {step.meta && (
          <div className="mt-1 text-xs text-muted-foreground">{step.meta}</div>
        )}
      </Link>
    );
  }

  return (
    <>
      <p className={labelClass}>{step.label}</p>
      {step.meta && (
        <div className="mt-1 text-xs text-muted-foreground">{step.meta}</div>
      )}
    </>
  );
}

function StepMarker({ state, index }: { state: StepState; index: number }) {
  return (
    <div
      className={cn(
        "relative z-10 flex size-[22px] shrink-0 items-center justify-center rounded-full ring-1 bg-background",
        state === "done" && "bg-success/15 text-success ring-success/40",
        state === "current" &&
          "bg-primary/15 text-primary ring-2 ring-primary/50",
        state === "pending" && "text-muted-foreground/60 ring-border",
        state === "blocked" && "bg-warning/15 text-warning ring-warning/40",
      )}
    >
      {state === "done" ? (
        <Check className="size-3" />
      ) : (
        <span className="text-[10px] font-semibold">{index}</span>
      )}
    </div>
  );
}

function StateChip({
  state,
  hasAction = false,
}: {
  state: StepState;
  hasAction?: boolean;
}) {
  if (state === "current" && !hasAction) {
    return (
      <span className="self-start rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-primary">
        Now
      </span>
    );
  }
  if (state === "blocked") {
    return (
      <span className="self-start rounded-full bg-warning/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-warning">
        Blocked
      </span>
    );
  }
  return null;
}

function useTransition() {
  const router = useRouter();
  return useAction(adminTransitionCampaignStatusAction, {
    onSuccess: () => {
      toast.success("Campaign status updated");
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError || "Failed to update campaign status");
    },
  });
}

export function CancelCampaignButton({ campaign }: { campaign: Campaign }) {
  const { execute, status } = useTransition();
  const isPending = status === "executing";
  const canCancel = getNextStatuses(campaign.status as CampaignStatus).includes(
    "cancelled",
  );

  if (!canCancel) return null;

  return (
    <ConfirmDialog
      title="Cancel this campaign?"
      description="The campaign will be marked as cancelled. This action cannot be undone."
      confirmLabel="Cancel campaign"
      variant="destructive"
      onConfirm={() =>
        execute({ campaignId: campaign.id, newStatus: "cancelled" })
      }
      isPending={isPending}
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-destructive"
        >
          Cancel campaign
        </Button>
      }
    />
  );
}

function ApproveButton({
  campaign,
  invoicePaid,
}: {
  campaign: Campaign;
  invoicePaid: boolean;
}) {
  const { execute, status } = useTransition();
  const isPending = status === "executing";
  return (
    <ConfirmDialog
      title="Approve this campaign?"
      description="Approving will release payouts to creators and issue self-billed invoices. The campaign can no longer be modified."
      confirmLabel="Approve campaign"
      onConfirm={() =>
        execute({ campaignId: campaign.id, newStatus: "completed" })
      }
      isPending={isPending}
      trigger={
        <Button type="button" disabled={!invoicePaid}>
          Approve campaign
        </Button>
      }
    />
  );
}

function ActivateDialog({
  campaign,
  platformFeeAmount,
}: {
  campaign: Campaign & { brand: BrandRel | null; lineItems: LineItemRel[] };
  platformFeeAmount: number;
}) {
  const { execute, status } = useTransition();
  const isPending = status === "executing";
  const lineItems = campaign.lineItems;
  const lineItemsTotal = lineItems.reduce((sum, li) => sum + li.amount, 0);
  const totalAmount = lineItemsTotal + platformFeeAmount;
  const hasLineItems = lineItems.length > 0;

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button">Activate campaign</Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Activate Campaign</AlertDialogTitle>
        </AlertDialogHeader>
        <div className="space-y-4 text-sm">
          <p className="text-muted-foreground">
            This will create a Stripe invoice for the brand and set up pending
            payouts for each creator. This action cannot be undone.
          </p>
          <Separator />
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Brand
              </dt>
              <dd className="mt-0.5 font-medium">
                {campaign.brand?.organization.name ?? "-"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Payment Terms
              </dt>
              <dd className="mt-0.5 font-medium">
                {campaign.brand?.paymentTerms ?? 30} days
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Invoice Total
              </dt>
              <dd className="mt-0.5 font-semibold font-mono">
                {hasLineItems
                  ? formatCurrency(totalAmount, campaign.currency)
                  : "-"}
              </dd>
            </div>
          </dl>
          {!hasLineItems && (
            <p className="text-destructive text-xs font-medium">
              This campaign needs at least one creator line item before it can
              be activated.
            </p>
          )}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() =>
              execute({ campaignId: campaign.id, newStatus: "active" })
            }
            disabled={isPending || !hasLineItems}
          >
            {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Activate &amp; Send Invoice
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function PayoutsRows({
  payouts,
  invoice,
  invoicePaid,
  campaignStatus,
  campaignCurrency,
}: {
  payouts: EnrichedPayout[];
  invoice: InvoiceSummary;
  invoicePaid: boolean;
  campaignStatus: string;
  campaignCurrency: string;
}) {
  return (
    <ul className="ml-0.5 space-y-2 border-l border-border/40 pl-4">
      {payouts.map((payout) => {
        const status = getPayoutStatus(payout, invoicePaid);
        const amount = payout.lineItem?.amount ?? 0;
        const amountFormatted = formatCurrency(amount, campaignCurrency);
        const gate = releasablePayoutGate({
          payout: { stripeTransferId: payout.stripeTransferId },
          invoice: invoice
            ? { stripeInvoiceStatus: invoice.stripeInvoiceStatus }
            : null,
          campaign: { status: campaignStatus },
          lineItem: payout.lineItem ? { amount } : null,
        });

        const rowBody = (
          <>
            <span className="font-medium text-foreground">
              {payout.creator.name}
            </span>
            {payout.lineItem && (
              <span className="font-mono tabular-nums text-muted-foreground">
                {amountFormatted}
              </span>
            )}
            {status !== "released" && <StatusBadge status={status} />}
          </>
        );

        if (payout.transfer) {
          return (
            <li key={payout.id} id={`payout-${payout.id}`}>
              <Link
                href={`https://dashboard.stripe.com/transfers/${payout.transfer.id}`}
                target="_blank"
                rel="noreferrer"
                className="group/row -mx-2 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-1 text-xs transition-colors hover:bg-muted/50"
              >
                {rowBody}
                <ArrowUpRight className="size-3 text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100" />
              </Link>
            </li>
          );
        }

        return (
          <li key={payout.id} id={`payout-${payout.id}`} className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              {rowBody}
            </div>
            {gate.eligible ? (
              <ReleaseSinglePayoutButton
                payoutId={payout.id}
                creatorName={payout.creator.name}
                amountFormatted={amountFormatted}
                variant="labeled"
              />
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-block">
                    <ReleaseSinglePayoutButton
                      payoutId={payout.id}
                      creatorName={payout.creator.name}
                      amountFormatted={amountFormatted}
                      variant="labeled"
                      disabled
                    />
                  </span>
                </TooltipTrigger>
                <TooltipContent>{gate.reason}</TooltipContent>
              </Tooltip>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function SelfBilledRows({ payouts }: { payouts: EnrichedPayout[] }) {
  return (
    <ul className="ml-0.5 space-y-2 border-l border-border/40 pl-4">
      {payouts.map((payout) => {
        const name = (
          <span className="font-medium text-foreground">
            {payout.creator.name}
          </span>
        );

        if (
          payout.selfBillingStatus === "issued" &&
          payout.selfBilledInvoice?.hostedUrl
        ) {
          return (
            <li key={payout.id}>
              <Link
                href={payout.selfBilledInvoice.hostedUrl}
                target="_blank"
                rel="noreferrer"
                className="group/row -mx-2 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-1 text-xs transition-colors hover:bg-muted/50"
              >
                {name}
                <ArrowUpRight className="size-3 text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100" />
              </Link>
            </li>
          );
        }

        return (
          <li
            key={payout.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
          >
            {name}
            {payout.selfBillingStatus !== "issued" && (
              <StatusBadge status={payout.selfBillingStatus} />
            )}
            {payout.selfBillingStatus === "failed" && (
              <RetrySelfBilledInvoiceButton payoutId={payout.id} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function CancelledPanel({ campaign }: { campaign: Campaign }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-5 py-4">
      <span className="mt-0.5 flex size-6 items-center justify-center rounded-full bg-destructive/15 text-destructive ring-1 ring-destructive/30">
        <X className="size-3.5" />
      </span>
      <div>
        <p className="text-sm font-medium">Campaign cancelled</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {campaign.name} was cancelled. No further lifecycle actions are
          available.
        </p>
      </div>
    </div>
  );
}
