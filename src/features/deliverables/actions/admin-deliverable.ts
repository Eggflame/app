"use server";

import {
  approveDeliverable,
  getDeliverableLegalityContext,
  unapproveDeliverable,
  updateDeliverableDescription,
} from "@/features/deliverables/db";
import {
  deliverableIdSchema,
  editDeliverableBriefSchema,
} from "@/features/deliverables/schema";
import {
  canApprove,
  canEditDescription,
  canUnapprove,
} from "@/features/deliverables/status";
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

    const count = await approveDeliverable(parsedInput.deliverableId);
    if (count === 0) throw new ActionError(RACE_MESSAGE);

    return { deliverableId: parsedInput.deliverableId, status: "approved" };
  });

export const adminUnapproveDeliverableAction = adminActionClient
  .inputSchema(deliverableIdSchema)
  .action(async ({ parsedInput }) => {
    const ctx = await getDeliverableLegalityContext(parsedInput.deliverableId);
    if (!ctx) throw new ActionError("Deliverable not found");
    if (ctx.status !== "approved") {
      throw new ActionError("Only approved deliverables can be un-approved.");
    }
    if (!canUnapprove({ payoutTransferId: ctx.payoutTransferId })) {
      throw new ActionError(
        "This payout has already been released; the deliverable can no longer be un-approved.",
      );
    }

    const count = await unapproveDeliverable(parsedInput.deliverableId);
    if (count === 0) throw new ActionError(RACE_MESSAGE);

    return { deliverableId: parsedInput.deliverableId, status: "pending" };
  });

export const adminEditDeliverableBriefAction = adminActionClient
  .inputSchema(editDeliverableBriefSchema)
  .action(async ({ parsedInput }) => {
    const ctx = await getDeliverableLegalityContext(parsedInput.deliverableId);
    if (!ctx) throw new ActionError("Deliverable not found");
    if (!canEditDescription({ status: ctx.status })) {
      throw new ActionError(
        "An approved deliverable's brief can no longer be edited.",
      );
    }

    const count = await updateDeliverableDescription(
      parsedInput.deliverableId,
      parsedInput.description,
    );
    if (count === 0) throw new ActionError(RACE_MESSAGE);

    return {
      deliverableId: parsedInput.deliverableId,
      description: parsedInput.description,
    };
  });
