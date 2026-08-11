"use server";

import { requireShortLinkBaseUrl } from "@/config/app";
import {
  DeliverableAlreadyLinkedError,
  getDeliverableTrackedLink,
  mintTrackedLink,
  updateTrackedLinkDestination,
  updateTrackedLinkExpiry,
} from "@/features/deliverables/db";
import {
  trackedLinkDestinationSchema,
  trackedLinkExpirySchema,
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
    if (ctx.trackedLink) throw new ActionError(ALREADY_LINKED);

    // Read the configured base *before* the write. A missing base after the
    // insert would leave an orphaned link the admin can neither see nor
    // re-mint, and there is no delete to undo it with.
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
        expiresAt: null,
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

export const adminSetTrackedLinkExpiryAction = adminActionClient
  .inputSchema(trackedLinkExpirySchema)
  .action(async ({ parsedInput }) => {
    const ctx = await getDeliverableTrackedLink(parsedInput.deliverableId);
    if (!ctx) throw new ActionError("Deliverable not found");
    if (!ctx.trackedLink) throw new ActionError(NOT_LINKED);

    const count = await updateTrackedLinkExpiry(
      parsedInput.deliverableId,
      parsedInput.expiresAt,
    );
    if (count === 0) throw new ActionError(RACE_MESSAGE);

    return {
      deliverableId: parsedInput.deliverableId,
      expiresAt: parsedInput.expiresAt,
    };
  });
