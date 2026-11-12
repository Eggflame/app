import type { CampaignStatus } from "@/features/campaigns/status";
import { willAutoRelease } from "./derive-row-action";
import type { Tone } from "./rail-card";
import type { SettlementRow } from "./types";

export type DeliverableCta = "approve" | "release" | "retry";

export type DeliverableNextAction = {
  tone: Tone;
  eyebrow: string;
  title: string;
  description: string;
  cta: DeliverableCta | null;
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
  },
  cancelled: {
    tone: "waiting",
    eyebrow: "Cancelled",
    title: "Campaign cancelled",
    description: "No payout will be released for this deliverable.",
  },
  completed: {
    tone: "waiting",
    eyebrow: "Closed",
    title: "Campaign completed",
    description: "The campaign closed without a payout for this deliverable.",
  },
};

export function deriveDeliverableNextAction(
  row: Pick<
    SettlementRow,
    | "deliverable"
    | "payout"
    | "eligible"
    | "invoicePaid"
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
  if (row.payout?.selfBilling === "failed") {
    return {
      tone: "error",
      eyebrow: "Action needed",
      title: "Retry the self-billed invoice",
      description:
        "The payout transferred, but the self-billed invoice couldn't be generated.",
      cta: "retry",
    };
  }
  if (row.payout?.transferId) {
    return {
      tone: "success",
      eyebrow: "Settled",
      title: "Payout released",
      description: `${amountLabel} transferred to ${row.creatorName}.`,
      cta: null,
    };
  }
  if (campaignStatus !== "active") {
    return { ...INACTIVE[campaignStatus], cta: null };
  }
  if (row.deliverable?.status !== "approved" && locked) {
    return {
      tone: "waiting",
      eyebrow: "Archived",
      title: "Campaign archived",
      description: "Unarchive the campaign to approve this deliverable.",
      cta: null,
    };
  }
  if (row.deliverable?.status !== "approved") {
    return {
      tone: "action",
      eyebrow: "Next up",
      title: "Approve the deliverable",
      description: willAutoRelease(row)
        ? `Approving releases ${amountLabel} to ${row.creatorName} immediately.`
        : row.invoicePaid
          ? "The invoice is paid. Release the payout by hand after approving."
          : `The payout stays queued until ${brandName} pays the invoice.`,
      cta: "approve",
    };
  }
  if (!row.invoicePaid) {
    return {
      tone: "waiting",
      eyebrow: "Waiting on payment",
      title: `Waiting on ${brandName}`,
      description:
        row.payoutMode === "auto"
          ? `${amountLabel} releases as soon as the invoice is paid.`
          : `${amountLabel} can be released once the invoice is paid.`,
      cta: null,
    };
  }
  if (!row.eligible) {
    return {
      tone: "waiting",
      eyebrow: "Action needed",
      title: "Payout can't be released",
      description: "The payout amount must be greater than 0.",
      cta: null,
    };
  }
  if (locked) {
    return {
      tone: "waiting",
      eyebrow: "Archived",
      title: "Campaign archived",
      description: "Unarchive the campaign to release this payout.",
      cta: null,
    };
  }
  return {
    tone: "action",
    eyebrow: "Next up",
    title: "Release the payout",
    description: `Approved and the invoice is paid. ${amountLabel} is ready to transfer.`,
    cta: "release",
  };
}
