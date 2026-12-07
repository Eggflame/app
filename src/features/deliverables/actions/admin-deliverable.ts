"use server";

import {
  isCampaignLocked,
  LOCKED_CAMPAIGN_MESSAGE,
} from "@/features/campaigns/lock";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { parseCampaignDate } from "@/features/campaigns/schema";
import {
  approveDeliverable,
  getDeliverableLegalityContext,
  unapproveDeliverable,
  updateDeliverableDescription,
} from "@/features/deliverables/db";
import {
  deliverableIdSchema,
  editDeliverableBriefSchema,
  unapproveDeliverableSchema,
} from "@/features/deliverables/schema";
import { canApprove, canUnapprove } from "@/features/deliverables/status";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const RACE_MESSAGE =
  "Deliverable changed since it was loaded. Refresh and try again.";

export const adminApproveDeliverableAction = adminActionClient
  .inputSchema(deliverableIdSchema)
  .action(async ({ parsedInput }) => {
    const ctx = await getDeliverableLegalityContext(parsedInput.deliverableId);
    if (!ctx) throw new ActionError("Deliverable not found");
    if (ctx.status === "approved") {
      throw new ActionError("Deliverable is already approved");
    }
    if (!canApprove({ campaignStatus: ctx.campaignStatus })) {
      throw new ActionError(
        "Deliverables can only be approved while the campaign is active.",
      );
    }
    if (
      isCampaignLocked({
        status: ctx.campaignStatus,
        archivedAt: ctx.campaignArchivedAt,
      })
    ) {
      throw new ActionError(LOCKED_CAMPAIGN_MESSAGE);
    }

    const approvedAt = new Date();
    const count = await approveDeliverable(
      parsedInput.deliverableId,
      approvedAt,
    );
    if (count === 0) throw new ActionError(RACE_MESSAGE);

    // Approval is one of the two gates: reconcile auto-releases the payout and
    // auto-completes the campaign if the invoice is already paid. Idempotent and
    // best-effort — the invoice.paid webhook reconciles again if this is skipped.
    try {
      await reconcileCampaign(ctx.campaignId);
    } catch (error) {
      logger.error(
        {
          error,
          campaignId: ctx.campaignId,
          deliverableId: parsedInput.deliverableId,
        },
        "reconcileCampaign after deliverable approval threw; the invoice.paid webhook will retry",
      );
    }
    const after = await getDeliverableLegalityContext(
      parsedInput.deliverableId,
    ).catch(() => null);
    return {
      deliverableId: parsedInput.deliverableId,
      status: "approved",
      approvedAt,
      transferFired: !after || !canUnapprove(after),
    };
  });

export const adminUnapproveDeliverableAction = adminActionClient
  .inputSchema(unapproveDeliverableSchema)
  .action(async ({ parsedInput }) => {
    const ctx = await getDeliverableLegalityContext(parsedInput.deliverableId);
    if (!ctx) throw new ActionError("Deliverable not found");
    if (
      isCampaignLocked({
        status: ctx.campaignStatus,
        archivedAt: ctx.campaignArchivedAt,
      })
    ) {
      throw new ActionError(LOCKED_CAMPAIGN_MESSAGE);
    }
    if (ctx.status !== "approved") {
      throw new ActionError("Only approved deliverables can be un-approved.");
    }
    if (!canUnapprove(ctx)) {
      throw new ActionError(
        ctx.payoutTransferId
          ? "This payout has already been released; the deliverable can no longer be un-approved."
          : "A transfer for this payout was already started; the deliverable can no longer be un-approved.",
      );
    }

    const count = await unapproveDeliverable(
      parsedInput.deliverableId,
      parsedInput.approvedAt,
    );
    if (count === 0) throw new ActionError(RACE_MESSAGE);
    return { deliverableId: parsedInput.deliverableId, status: "pending" };
  });

export const adminEditDeliverableBriefAction = adminActionClient
  .inputSchema(editDeliverableBriefSchema)
  .action(async ({ parsedInput }) => {
    const ctx = await getDeliverableLegalityContext(parsedInput.deliverableId);
    if (!ctx) throw new ActionError("Deliverable not found");
    if (
      isCampaignLocked({
        status: ctx.campaignStatus,
        archivedAt: ctx.campaignArchivedAt,
      })
    ) {
      throw new ActionError(LOCKED_CAMPAIGN_MESSAGE);
    }
    const parsedDeadline =
      parsedInput.deadline === undefined
        ? undefined
        : parseCampaignDate(parsedInput.deadline);
    const count = await updateDeliverableDescription(
      parsedInput.deliverableId,
      parsedInput.description,
      parsedDeadline,
    );
    if (count === 0) throw new ActionError("Deliverable not found");
    return {
      deliverableId: parsedInput.deliverableId,
      description: parsedInput.description,
      ...(parsedInput.deadline !== undefined && {
        deadline: parsedInput.deadline,
      }),
    };
  });
