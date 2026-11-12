"use server";

import { requireShortLinkBaseUrl } from "@/config/app";
import {
  isCampaignLocked,
  LOCKED_CAMPAIGN_MESSAGE,
} from "@/features/campaigns/lock";
import {
  DeliverableAlreadyLinkedError,
  deleteTrackedLink,
  getDeliverableTrackedLink,
  mintTrackedLink,
  resetTrackedLinkClicks,
  updateTrackedLinkDestination,
} from "@/features/deliverables/db";
import {
  deliverableIdSchema,
  trackedLinkDestinationSchema,
} from "@/features/deliverables/schema";
import { trackedLinkUrl } from "@/features/deliverables/tracked-link";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const ALREADY_LINKED = "This deliverable already has a short link.";
const NOT_LINKED = "This deliverable has no short link yet.";
const RACE_MESSAGE =
  "Short link changed since it was loaded. Refresh and try again.";

export const adminCreateTrackedLinkAction = adminActionClient
  .inputSchema(trackedLinkDestinationSchema)
  .action(async ({ parsedInput }) => {
    const ctx = await getDeliverableTrackedLink(parsedInput.deliverableId);
    if (!ctx) throw new ActionError("Deliverable not found");
    if (isCampaignLocked(ctx.campaign)) {
      throw new ActionError(LOCKED_CAMPAIGN_MESSAGE);
    }
    if (ctx.trackedLink) throw new ActionError(ALREADY_LINKED);

    // Read the configured base *before* the write. A missing base after the
    // insert would leave a link the admin cannot see.
    requireShortLinkBaseUrl();

    try {
      const link = await mintTrackedLink(
        parsedInput.deliverableId,
        parsedInput.destinationUrl,
      );
      return {
        deliverableId: parsedInput.deliverableId,
        slug: link.slug,
        destinationUrl: link.destinationUrl,
        shortUrl: trackedLinkUrl(link.slug),
      };
    } catch (error) {
      if (error instanceof DeliverableAlreadyLinkedError) {
        throw new ActionError(ALREADY_LINKED);
      }
      throw error;
    }
  });

export const adminEditTrackedLinkDestinationAction = adminActionClient
  .inputSchema(trackedLinkDestinationSchema)
  .action(async ({ parsedInput }) => {
    const ctx = await getDeliverableTrackedLink(parsedInput.deliverableId);
    if (!ctx) throw new ActionError("Deliverable not found");
    if (isCampaignLocked(ctx.campaign)) {
      throw new ActionError(LOCKED_CAMPAIGN_MESSAGE);
    }
    if (!ctx.trackedLink) throw new ActionError(NOT_LINKED);

    const count = await updateTrackedLinkDestination(
      parsedInput.deliverableId,
      parsedInput.destinationUrl,
    );
    if (count === 0) throw new ActionError(RACE_MESSAGE);

    return {
      deliverableId: parsedInput.deliverableId,
      slug: ctx.trackedLink.slug,
      destinationUrl: parsedInput.destinationUrl,
      shortUrl: trackedLinkUrl(ctx.trackedLink.slug),
    };
  });

export const adminDeleteTrackedLinkAction = adminActionClient
  .inputSchema(deliverableIdSchema)
  .action(async ({ parsedInput }) => {
    const ctx = await getDeliverableTrackedLink(parsedInput.deliverableId);
    if (!ctx) throw new ActionError("Deliverable not found");
    if (isCampaignLocked(ctx.campaign)) {
      throw new ActionError(LOCKED_CAMPAIGN_MESSAGE);
    }
    if (!ctx.trackedLink) throw new ActionError(NOT_LINKED);

    const count = await deleteTrackedLink(parsedInput.deliverableId);
    if (count === 0) throw new ActionError(RACE_MESSAGE);

    return { deliverableId: parsedInput.deliverableId };
  });

export const adminResetTrackedLinkClicksAction = adminActionClient
  .inputSchema(deliverableIdSchema)
  .action(async ({ parsedInput }) => {
    const ctx = await getDeliverableTrackedLink(parsedInput.deliverableId);
    if (!ctx) throw new ActionError("Deliverable not found");
    if (isCampaignLocked(ctx.campaign)) {
      throw new ActionError(LOCKED_CAMPAIGN_MESSAGE);
    }
    if (!ctx.trackedLink) throw new ActionError(NOT_LINKED);

    const count = await resetTrackedLinkClicks(parsedInput.deliverableId);
    if (count === 0) throw new ActionError(RACE_MESSAGE);

    return { deliverableId: parsedInput.deliverableId };
  });
