"use client";

import Link from "next/link";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import {
  ChevronDownIcon,
  ExternalLinkIcon,
  SpinnerIcon,
} from "@/components/icons";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { TextLink } from "@/components/shared/text-link";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  invoiceIncludesVat,
  NL_VAT_INCLUSIVE_LABEL,
} from "@/features/campaigns/invoice-totals";
import {
  adminIssueReplacementInvoiceAction,
  adminRetryCampaignInvoiceAction,
} from "@/features/invoices/actions";
import {
  type BalanceShortfall,
  balanceShortfallParts,
  computeBalanceShortfall,
} from "@/features/payouts/balance-shortfall";
import {
  INVOICE_ADJUSTED_REASON,
  isInvoiceRefundedOrCredited,
} from "@/features/payouts/eligibility";
import { RetrySelfBilledInvoiceButton } from "@/features/self-billed-invoices/components/admin/retry-button";
import { formatCurrency, formatDate } from "@/lib/format";
import { type Cents, sumCents } from "@/lib/money";
import { whenSucceeded } from "@/lib/when-succeeded";
import { deriveNextAction } from "./derive-next-action";
import { RailCard, type Tone, ToneEyebrow } from "./rail-card";
import { isRowPayoutReleased } from "./row-status";
import { useSettlementActions } from "./settlement-actions-provider";
import type {
  CampaignSummary,
  InvoiceSummary,
  PreviousInvoiceSummary,
  SettlementRow,
} from "./types";

interface NextActionCardProps {
  campaign: CampaignSummary;
  locked: boolean;
  brandName: string;
  invoice: InvoiceSummary | null;
  invoiceTotal: Cents;
  rows: SettlementRow[];
  /** Stacks the card as a side rail: timeline above, money below, full-width CTA. */
  rail?: {
    lifecycle: React.ReactNode;
    money: React.ReactNode;
    details?: React.ReactNode;
  };
  /** Platform available balance in the invoice currency, or null when not read. */
  availableBalanceCents: Cents | null;
  /** Dashboard URL for the platform balance, computed server-side. */
  stripeBalanceUrl: string;
  /** Voided invoices raised before the current one, newest first. */
  previousInvoices: PreviousInvoiceSummary[];
}

export function NextActionCard({
  campaign,
  locked,
  brandName,
  invoice,
  invoiceTotal,
  rows,
  rail,
  availableBalanceCents,
  stripeBalanceUrl,
  previousInvoices,
}: NextActionCardProps) {
  const action = deriveNextAction({
    campaignStatus: campaign.status,
    locked,
    invoice,
    rows,
    invoiceTotal,
  });
  const currency = campaign.currency;
  const totalLabel = formatCurrency(
    invoiceTotal,
    invoice?.currency ?? currency,
  );

  const content = renderContent(action, {
    campaign,
    brandName,
    invoice,
    currency,
    totalLabel,
    rows,
    availableBalanceCents,
    stripeBalanceUrl,
  });

  if (rail) {
    return (
      <RailCard
        stages={rail.lifecycle}
        next={content}
        facts={rail.money}
        details={rail.details}
        previousInvoices={
          previousInvoices.length > 0 ? (
            <PreviousInvoicesList invoices={previousInvoices} />
          ) : undefined
        }
      />
    );
  }

  return (
    <section className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <ToneEyebrow tone={content.tone}>{content.eyebrow}</ToneEyebrow>
          <p className="mt-1 text-sm font-medium">{content.title}</p>
          {content.description && (
            <p className="mt-0.5 text-small text-muted-foreground">
              {content.description}
            </p>
          )}
        </div>
        {content.cta && <div className="shrink-0">{content.cta}</div>}
      </div>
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
  invoice: InvoiceSummary | null;
  currency: string;
  totalLabel: string;
  rows: SettlementRow[];
  availableBalanceCents: Cents | null;
  stripeBalanceUrl: string;
};

/**
 * Maps the priority-ladder result from `deriveNextAction` to card copy and
 * its CTA. `activate-draft` never actually reaches this card: draft
 * campaigns render their own footer instead (#264), and `deriveNextAction`
 * is shared with the admin campaigns table's "Waiting on" column, so the
 * branch stays for that caller's sake.
 */
function renderContent(
  action: ReturnType<typeof deriveNextAction>,
  {
    campaign,
    brandName,
    invoice,
    currency,
    totalLabel,
    rows,
    availableBalanceCents,
    stripeBalanceUrl,
  }: RenderContext,
): Content {
  const adjusted = isInvoiceRefundedOrCredited(invoice);
  const adjustments = [
    [invoice?.amountRefunded, "refunded"],
    [invoice?.amountCredited, "credited"],
  ]
    .flatMap(([cents, verb]) =>
      typeof cents === "number" && cents > 0
        ? [`${formatCurrency(cents, invoice?.currency ?? currency)} ${verb}`]
        : [],
    )
    .join(" · ");
  const released = rows.filter(isRowPayoutReleased);
  const paidCreators = new Set(released.map((r) => r.creatorOrganizationId))
    .size;
  const paidTo = `${formatCurrency(
    sumCents(...released.map((r) => r.amountCents)),
    currency,
  )} paid to ${paidCreators} creator${paidCreators === 1 ? "" : "s"}`;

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
      };

    case "invoice-missing":
      return {
        tone: "error",
        eyebrow: "Action needed",
        title: "The Stripe invoice was never created",
        description:
          "Activation succeeded, but no Stripe invoice was created. Retry to create, finalize, and send it.",
        cta: (
          <RetryInvoiceCreationButton
            campaignId={campaign.id}
            hasDraft={false}
          />
        ),
      };

    case "invoice-draft":
      return {
        tone: "error",
        eyebrow: "Action needed",
        title: "The Stripe invoice is still a draft",
        description:
          "The previous attempt left a draft invoice in Stripe. Retry to finish and send that draft.",
        cta: <RetryInvoiceCreationButton campaignId={campaign.id} hasDraft />,
      };

    case "archived-invoice":
      return {
        tone: "waiting",
        eyebrow: "Archived",
        title: "Campaign archived",
        description:
          invoice?.stripeInvoiceStatus === "draft"
            ? "Unarchive the campaign to finish and send the draft brand invoice."
            : "Unarchive the campaign to retry creating the brand invoice.",
      };

    case "invoice-unresolvable": {
      const stripeLink = (
        <Button variant="outline" asChild>
          <a
            href={invoice?.stripeDashboardUrl}
            target="_blank"
            rel="noreferrer"
          >
            Open in Stripe
            <ExternalLinkIcon className="size-3.5" />
          </a>
        </Button>
      );
      return {
        tone: "error",
        eyebrow: "Action needed",
        title: `The invoice is ${invoice?.stripeInvoiceStatus}`,
        description: action.replaceable
          ? `A creator payout was already released, so the campaign cannot return to draft. Bill ${brandName} again with a replacement invoice for ${totalLabel}.`
          : "Payments cannot be collected on this invoice. Resolve it in Stripe to keep settlement moving.",
        cta: action.replaceable ? (
          <div className="flex flex-wrap gap-2">
            <IssueReplacementInvoiceButton
              campaignId={campaign.id}
              brandName={brandName}
              totalLabel={totalLabel}
            />
            {stripeLink}
          </div>
        ) : (
          stripeLink
        ),
      };
    }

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
      const shortfall =
        availableBalanceCents != null
          ? computeBalanceShortfall({
              availableCents: availableBalanceCents,
              neededCents: action.sumCents,
              currency,
            })
          : null;
      return {
        tone: "action",
        eyebrow: "Next up",
        title: `Release ${action.payoutIds.length} payout${action.payoutIds.length === 1 ? "" : "s"} · ${sumLabel}`,
        description: (
          <>
            Deliverables approved and the invoice is paid. Ready to transfer.
            {shortfall && (
              <BalanceShortfallLine
                shortfall={shortfall}
                fundsAvailableAt={invoice?.fundsAvailableAt ?? null}
                stripeBalanceUrl={stripeBalanceUrl}
              />
            )}
          </>
        ),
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
          : adjusted
            ? `The brand invoice has ${adjustments}. Approving does not release a payout.`
            : "The invoice is paid, so approving auto-payout creators releases their transfer immediately.",
        cta: (
          <ApproveDeliverablesButton
            deliverableIds={action.deliverableIds}
            autoRelease={action.autoRelease}
          />
        ),
      };

    case "archived":
      return {
        tone: "waiting",
        eyebrow: "Archived",
        title: "Campaign archived",
        description: `Unarchive the campaign to approve ${action.pendingCount} deliverable${action.pendingCount === 1 ? "" : "s"}.`,
      };

    case "archived-release":
      return {
        tone: "waiting",
        eyebrow: "Archived",
        title: "Campaign archived",
        description: `Unarchive the campaign to release ${action.payoutCount} payout${action.payoutCount === 1 ? "" : "s"}.`,
      };

    case "waiting-on-payment":
      return {
        tone: "waiting",
        eyebrow: "Waiting on payment",
        title: `Waiting on ${brandName}`,
        description: adjusted
          ? `All deliverables are signed off. The brand invoice has ${adjustments}, so payouts stay blocked after payment.`
          : "All deliverables are signed off. Payouts release as soon as the invoice is paid.",
      };

    case "payouts-blocked": {
      const single = action.payouts.length === 1;
      return {
        tone: "error",
        eyebrow: "Action needed",
        title: single
          ? "Payout blocked"
          : `${action.payouts.length} payouts blocked`,
        description: `${adjustments}. ${INVOICE_ADJUSTED_REASON}${released.length > 0 ? ` ${paidTo}.` : ""}`,
        cta: (
          <div className="flex flex-wrap gap-2">
            {action.payouts.map((payout) => (
              <Button key={payout.payoutId} variant="outline" asChild>
                <Link href={`/admin/payouts/${payout.payoutId}`}>
                  {single ? "Review payout" : `Review ${payout.creatorName}`}
                </Link>
              </Button>
            ))}
          </div>
        ),
      };
    }

    case "settled": {
      const vatSuffix =
        invoice && invoiceIncludesVat(invoice)
          ? ` (${NL_VAT_INCLUSIVE_LABEL})`
          : "";
      const reversed = rows.filter(
        (r) => r.payout?.transferId && !isRowPayoutReleased(r),
      ).length;
      const reversedLabel =
        reversed === 1 ? "Payout reversed" : `${reversed} payouts reversed`;
      return {
        tone: reversed > 0 ? "error" : "success",
        eyebrow: reversed > 0 ? "Reversed" : "Settled",
        title: reversed > 0 ? reversedLabel : "Fully settled",
        description: `${[
          `${totalLabel} collected${vatSuffix}`,
          adjustments,
          released.length > 0 ? paidTo : "",
          action.pendingSelfBilled > 0
            ? `${action.pendingSelfBilled} self-billed invoice${action.pendingSelfBilled === 1 ? "" : "s"} pending`
            : "",
        ]
          .filter(Boolean)
          .join(" · ")}.`,
      };
    }
  }
}

function BalanceShortfallLine({
  shortfall,
  fundsAvailableAt,
  stripeBalanceUrl,
}: {
  shortfall: BalanceShortfall;
  fundsAvailableAt: Date | null;
  stripeBalanceUrl: string;
}) {
  const { prefix, linkLabel, suffix } = balanceShortfallParts(
    shortfall,
    fundsAvailableAt,
  );
  return (
    <span className="mt-1 block">
      {prefix}
      <a
        href={stripeBalanceUrl}
        target="_blank"
        rel="noreferrer"
        className="text-link hover:text-foreground"
      >
        {linkLabel}
      </a>
      {suffix}
    </span>
  );
}

function PreviousInvoicesList({
  invoices,
}: {
  invoices: PreviousInvoiceSummary[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex w-full items-center justify-between text-small text-muted-foreground hover:text-foreground">
        Previous invoices ({invoices.length})
        <ChevronDownIcon
          className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2 space-y-2">
        {invoices.map((invoice) => (
          <TextLink
            key={invoice.id}
            href={`/admin/invoices/${invoice.id}`}
            className="flex flex-col text-small"
          >
            <span className="flex items-center justify-between gap-3">
              <span className="truncate">
                {invoice.stripeInvoiceNumber ?? "Draft invoice"}
              </span>
              {invoice.stripeInvoiceAmountDue != null && (
                <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                  {formatCurrency(
                    invoice.stripeInvoiceAmountDue,
                    invoice.currency,
                  )}
                </span>
              )}
            </span>
            {invoice.stripeInvoiceVoidedAt && (
              <span className="text-xs text-muted-foreground">
                Voided {formatDate(invoice.stripeInvoiceVoidedAt)}
              </span>
            )}
          </TextLink>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

function RetryInvoiceCreationButton({
  campaignId,
  hasDraft,
}: {
  campaignId: string;
  hasDraft: boolean;
}) {
  const retryInvoice = useAction(adminRetryCampaignInvoiceAction, {
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to create invoice"),
  });
  const pending = retryInvoice.isPending;

  return (
    <ConfirmDialog
      title="Retry invoice creation?"
      description={
        hasDraft
          ? "This finishes and sends the existing draft invoice in Stripe. No second invoice is created."
          : "This creates, finalizes, and sends the brand invoice in Stripe. If a draft already exists, it is reused and not duplicated."
      }
      confirmLabel="Retry invoice creation"
      onConfirm={() =>
        whenSucceeded(retryInvoice.executeAsync({ campaignId }), () =>
          toast.success(
            hasDraft
              ? "Draft invoice finalized and sent on Stripe"
              : "Invoice created and sent on Stripe",
          ),
        )
      }
      isPending={pending}
      trigger={
        <Button variant="outline">
          {pending && <SpinnerIcon className="size-4 animate-spin" />}
          Retry invoice creation
        </Button>
      }
    />
  );
}

function IssueReplacementInvoiceButton({
  campaignId,
  brandName,
  totalLabel,
}: {
  campaignId: string;
  brandName: string;
  totalLabel: string;
}) {
  const issue = useAction(adminIssueReplacementInvoiceAction, {
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to issue replacement invoice"),
  });
  const pending = issue.isPending;

  const issueReplacement = async () => {
    await whenSucceeded(issue.executeAsync({ campaignId }), () =>
      toast.success("Replacement invoice sent"),
    );
  };

  return (
    <ConfirmDialog
      title="Issue replacement invoice?"
      description={`This creates, finalizes and emails a new ${totalLabel} invoice to ${brandName}. The voided invoice stays in history. Payouts and deliverables are not changed.`}
      confirmLabel="Issue replacement invoice"
      onConfirm={issueReplacement}
      isPending={pending}
      trigger={
        <Button>
          {pending && <SpinnerIcon className="size-4 animate-spin" />}
          Issue replacement invoice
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
  const { confirmRelease, releasePending } = useSettlementActions();

  return (
    <Button
      disabled={releasePending}
      onClick={() => confirmRelease({ payoutIds, creatorNames, sumLabel })}
    >
      {releasePending && <SpinnerIcon className="size-4 animate-spin" />}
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
  const { confirmApprove, approvePending } = useSettlementActions();

  return (
    <Button
      disabled={approvePending}
      onClick={() => confirmApprove({ deliverableIds, autoRelease })}
    >
      {approvePending && <SpinnerIcon className="size-4 animate-spin" />}
      Approve all
    </Button>
  );
}
