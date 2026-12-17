import type { CampaignStatus } from "@/features/campaigns/status";
import { INVOICE_ADJUSTED_REASON } from "@/features/payouts/eligibility";
import { formatDate } from "@/lib/format";
import { willAutoRelease } from "./derive-row-action";
import type { Tone } from "./rail-card";
import { isRowPayoutReleased } from "./row-status";
import type { SettlementRow } from "./types";

export type DeliverableCta = "approve" | "release" | "retry";

export type DeliverableStep = "approved" | "released" | "selfBilled";

export type DeliverableNextAction = {
  tone: Tone;
  eyebrow: string;
  title: string;
  description: string | null;
  cta: DeliverableCta | null;
  step: DeliverableStep | null;
};

const INACTIVE: Record<
  Exclude<CampaignStatus, "active">,
  Omit<DeliverableNextAction, "cta">
> = {
  draft: {
    tone: "waiting",
    eyebrow: "Not started",
    title: "Campaign not active yet",
    description: "Sign-off opens once the campaign is activated.",
    step: "approved",
  },
  cancelled: {
    tone: "waiting",
    eyebrow: "Cancelled",
    title: "Campaign cancelled",
    description: null,
    step: null,
  },
  completed: {
    tone: "waiting",
    eyebrow: "Closed",
    title: "Campaign completed",
    description: "The campaign closed without a payout for this deliverable.",
    step: "approved",
  },
};

export function deriveDeliverableNextAction(
  row: Pick<
    SettlementRow,
    | "deliverable"
    | "payout"
    | "eligible"
    | "invoicePaid"
    | "invoiceAdjusted"
    | "fundsAvailableAt"
    | "payoutMode"
    | "creatorName"
  >,
  {
    campaignStatus,
    locked,
    brandName,
    amountLabel,
  }: {
    campaignStatus: CampaignStatus;
    locked: boolean;
    brandName: string;
    amountLabel: string;
  },
): DeliverableNextAction {
  if (row.payout?.transferId && !isRowPayoutReleased(row)) {
    return {
      tone: "error",
      eyebrow: "Reversed",
      title: "Payout reversed",
      description:
        "Stripe reversed the transfer. Pay the creator again outside the app.",
      cta: null,
      step: "released",
    };
  }
  if (row.payout?.selfBilling === "failed") {
    return {
      tone: "error",
      eyebrow: "Action needed",
      title: "Retry the self-billed invoice",
      description:
        "The payout transferred, but the self-billed invoice couldn't be generated.",
      cta: "retry",
      step: "selfBilled",
    };
  }
  if (row.payout?.transferId) {
    return {
      tone: "success",
      eyebrow: "Settled",
      title: "Payout released",
      description: null,
      cta: null,
      step: null,
    };
  }
  if (campaignStatus !== "active") {
    const inactive = { ...INACTIVE[campaignStatus], cta: null };
    if (campaignStatus === "draft" && row.deliverable?.status === "approved") {
      return { ...inactive, description: null };
    }
    return inactive;
  }
  if (row.deliverable?.status !== "approved" && locked) {
    return {
      tone: "waiting",
      eyebrow: "Archived",
      title: "Campaign archived",
      description: "Unarchive the campaign to approve this deliverable.",
      cta: null,
      step: "approved",
    };
  }
  if (row.deliverable?.status !== "approved") {
    return {
      tone: "action",
      eyebrow: "Next up",
      title: "Approve the deliverable",
      description: willAutoRelease(row)
        ? `Approving releases ${amountLabel} to ${row.creatorName} immediately.`
        : row.invoiceAdjusted
          ? INVOICE_ADJUSTED_REASON
          : row.invoicePaid
            ? "The invoice is paid. Release the payout by hand after approving."
            : `The payout stays queued until ${brandName} pays the invoice.`,
      cta: "approve",
      step: "approved",
    };
  }
  if (!row.invoicePaid) {
    return {
      tone: "waiting",
      eyebrow: "Waiting on payment",
      title: `Waiting on ${brandName}`,
      description: null,
      cta: null,
      step: null,
    };
  }
  if (!row.eligible) {
    return {
      tone: "waiting",
      eyebrow: "Action needed",
      title: "Payout can't be released",
      description: row.invoiceAdjusted
        ? INVOICE_ADJUSTED_REASON
        : "The payout amount must be greater than 0.",
      cta: null,
      step: "released",
    };
  }
  if (locked) {
    return {
      tone: "waiting",
      eyebrow: "Archived",
      title: "Campaign archived",
      description: "Unarchive the campaign to release this payout.",
      cta: null,
      step: "released",
    };
  }
  return {
    tone: "action",
    eyebrow: "Next up",
    title: "Release the payout",
    description: "Approved and the invoice is paid.",
    cta: "release",
    step: "released",
  };
}

export function deriveLockNotice({
  campaignStatus,
  cancelledAt,
  archivedAt,
  locale,
}: {
  campaignStatus: CampaignStatus;
  cancelledAt: Date | null;
  archivedAt: Date | null;
  locale: string;
}): string | null {
  const on = (date: Date | null) =>
    date ? ` on ${formatDate(date, { locale })}` : "";
  if (campaignStatus === "cancelled") {
    return `This campaign was cancelled${on(cancelledAt)}. The deliverable is read only, and no payout will be released.`;
  }
  if (archivedAt) {
    return `This campaign was archived${on(archivedAt)}. The deliverable is read only. You can still edit the internal notes on the campaign. Unarchive the campaign to edit.`;
  }
  return null;
}
