import { generateTrackedLinkSlug } from "@/features/deliverables/tracked-link";
import { creatorVatSelect } from "@/features/self-billed-invoices/vat-treatment";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

/** Idempotent create-if-missing safety net. Returns the number created. */
export const ensureDeliverablesForCampaign = async (campaignId: string) => {
  // biome-ignore lint/plugin/no-unbounded-find-many: line items of one campaign
  const missing = await db.campaignLineItem.findMany({
    where: { campaignId, deliverable: { is: null } },
    select: { id: true },
  });
  if (missing.length === 0) return 0;

  await db.$transaction(
    missing.map((lineItem) =>
      db.deliverable.create({
        data: { lineItemId: lineItem.id, description: "" },
      }),
    ),
  );
  return missing.length;
};

export const getDeliverableLegalityContext = async (deliverableId: string) => {
  const deliverable = await db.deliverable.findUnique({
    where: { id: deliverableId },
    select: {
      status: true,
      lineItem: {
        select: {
          campaignId: true,
          campaign: { select: { status: true, archivedAt: true } },
          payouts: {
            select: { stripeTransferId: true, transferAttemptedAt: true },
          },
        },
      },
    },
  });
  if (!deliverable) return null;
  return {
    status: deliverable.status,
    campaignId: deliverable.lineItem.campaignId,
    campaignStatus: deliverable.lineItem.campaign.status,
    campaignArchivedAt: deliverable.lineItem.campaign.archivedAt,
    payoutTransferId:
      deliverable.lineItem.payouts.find((p) => p.stripeTransferId)
        ?.stripeTransferId ?? null,
    transferAttempted: deliverable.lineItem.payouts.some(
      (p) => p.transferAttemptedAt,
    ),
  };
};

/** Guarded status flips return the rows changed (0 if the guard failed). */
export const approveDeliverable = async (
  deliverableId: string,
  approvedAt = new Date(),
) => {
  const result = await db.deliverable.updateMany({
    where: { id: deliverableId, status: "pending" },
    data: { status: "approved", approvedAt },
  });
  return result.count;
};

export const claimDeliverableForRelease = async (lineItemId: string) => {
  const result = await db.deliverable.updateMany({
    where: { lineItemId, status: "approved" },
    data: { releaseClaimedAt: new Date() },
  });
  return result.count > 0;
};

export const unapproveDeliverable = async (
  deliverableId: string,
  approvedAt?: Date,
) => {
  const frozen = await db.payout.findFirst({
    where: {
      // biome-ignore lint/plugin/no-relation-filter-without-foreign-key: slow unapprove check (#1027)
      lineItem: { deliverable: { id: deliverableId } },
      OR: [
        { stripeTransferId: { not: null } },
        { transferAttemptedAt: { not: null } },
      ],
    },
    select: { id: true },
  });
  if (frozen) return 0;

  const result = await db.deliverable.updateMany({
    where: {
      id: deliverableId,
      status: "approved",
      approvedAt,
      OR: [{ releaseClaimedAt: null }, { releaseClaimedAt: { isSet: false } }],
    },
    data: { status: "pending", approvedAt: null },
  });
  return result.count;
};

export const getAdminDeliverableDetail = async (deliverableId: string) => {
  return await db.deliverable.findUnique({
    where: { id: deliverableId },
    include: {
      trackedLink: true,
      channel: { select: { platform: true, handle: true, url: true } },
      lineItem: {
        include: {
          campaign: {
            select: {
              id: true,
              name: true,
              currency: true,
              status: true,
              cancelledAt: true,
              archivedAt: true,
              brand: { select: { organization: { select: { name: true } } } },
            },
          },
          creator: {
            select: {
              organizationId: true,
              currency: true,
              payoutMode: true,
              organization: { select: { name: true } },
              channels: {
                select: { id: true, platform: true, handle: true, url: true },
                orderBy: { createdAt: "asc" },
              },
              ...creatorVatSelect,
            },
          },
          payouts: {
            include: {
              selfBilledInvoice: {
                select: {
                  stripeInvoiceHostedUrl: true,
                  stripeInvoiceNumber: true,
                  createdAt: true,
                },
              },
            },
          },
        },
      },
    },
  });
};

export const getTrackedLinkDailyClicks = async (
  trackedLinkId: string,
  from: Date,
) => {
  // biome-ignore lint/plugin/no-unbounded-find-many: daily clicks of one link from one date
  return await db.trackedLinkDailyClicks.findMany({
    where: { trackedLinkId, day: { gte: from } },
    select: { day: true, clickCount: true, filteredClickCount: true },
    orderBy: { day: "asc" },
  });
};

export const getDeliverablePublicationContext = async (
  deliverableId: string,
) => {
  const deliverable = await db.deliverable.findUnique({
    where: { id: deliverableId },
    select: {
      channelId: true,
      publishedAt: true,
      lineItem: {
        select: {
          creatorId: true,
          campaign: { select: { status: true, archivedAt: true } },
          creator: {
            select: { channels: { select: { id: true, platform: true } } },
          },
        },
      },
    },
  });
  if (!deliverable) return null;
  return {
    channelId: deliverable.channelId,
    publishedAt: deliverable.publishedAt,
    creatorId: deliverable.lineItem.creatorId,
    campaignStatus: deliverable.lineItem.campaign.status,
    campaignArchivedAt: deliverable.lineItem.campaign.archivedAt,
    channels: deliverable.lineItem.creator.channels,
  };
};

export const creatorOwnsChannel = async (
  channelId: string,
  creatorId: string,
) => {
  const channel = await db.channel.findFirst({
    where: { id: channelId, creatorId },
    select: { id: true },
  });
  return channel !== null;
};

export const markDeliverablePublished = async (
  deliverableId: string,
  data: { publishedUrl: string; publishedAt: Date; channelId: string },
) => {
  await db.deliverable.update({ where: { id: deliverableId }, data });
};

export const updateDeliverableDescription = async (
  deliverableId: string,
  description: string,
  deadline?: Date | null,
) => {
  const result = await db.deliverable.updateMany({
    where: { id: deliverableId },
    data: {
      description,
      ...(deadline !== undefined && { deadline }),
    },
  });
  return result.count;
};

/**
 * Prisma reports a unique-index violation as P2002. On MongoDB `meta.target` is
 * the *index name* as a bare string (`slug_1`), not the field name and not the
 * array the relational connectors return, so the match is by substring and both
 * shapes are accepted. An unrecognised shape returns null and is rethrown:
 * guessing "slug" there would burn every retry on the wrong error.
 */
const uniqueViolationFields = (error: unknown): string[] | null => {
  if (typeof error !== "object" || error === null) return null;
  const candidate = error as { code?: unknown; meta?: { target?: unknown } };
  if (candidate.code !== "P2002") return null;
  const target = candidate.meta?.target;
  if (typeof target === "string") return [target];
  if (Array.isArray(target) && target.length > 0) return target.map(String);
  return null;
};

export class DeliverableAlreadyLinkedError extends Error {
  constructor() {
    super("Deliverable already has a tracked link");
    this.name = "DeliverableAlreadyLinkedError";
  }
}

const MAX_SLUG_ATTEMPTS = 6;

export const getDeliverableTrackedLink = async (deliverableId: string) => {
  const deliverable = await db.deliverable.findUnique({
    where: { id: deliverableId },
    select: {
      id: true,
      trackedLink: { select: { slug: true, destinationUrl: true } },
      lineItem: {
        select: { campaign: { select: { status: true, archivedAt: true } } },
      },
    },
  });
  if (!deliverable) return null;
  return {
    trackedLink: deliverable.trackedLink,
    campaign: deliverable.lineItem.campaign,
  };
};

/**
 * Mints the one link a deliverable ever gets. The slug is random rather than
 * derived, so the only way to know it is taken is to be told by the unique
 * index; a collision is retried with a fresh slug.
 */
export const mintTrackedLink = async (
  deliverableId: string,
  destinationUrl: string,
) => {
  for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS; attempt += 1) {
    try {
      // biome-ignore lint/plugin/no-db-call-in-loop: retries a slug collision a fixed number of times
      return await db.trackedLink.create({
        data: {
          deliverableId,
          destinationUrl,
          slug: generateTrackedLinkSlug(),
        },
        select: { slug: true, destinationUrl: true },
      });
    } catch (error) {
      const fields = uniqueViolationFields(error);
      if (!fields) throw error;
      if (fields.some((field) => field.includes("deliverable"))) {
        throw new DeliverableAlreadyLinkedError();
      }
      logger.warn(
        { deliverableId, attempt },
        "Tracked link slug collided; retrying with a fresh slug",
      );
    }
  }
  throw new Error(
    `Could not mint a unique tracked link slug for deliverable ${deliverableId}`,
  );
};

/** The campaign destination and the deliverables of the campaign with no link. */
export const getCampaignUnlinkedDeliverables = async (campaignId: string) => {
  const campaign = await db.campaign.findUnique({
    where: { id: campaignId },
    select: {
      destinationUrl: true,
      lineItems: {
        select: {
          deliverable: {
            select: { id: true, trackedLink: { select: { id: true } } },
          },
        },
      },
    },
  });
  if (!campaign) return null;
  return {
    destinationUrl: campaign.destinationUrl,
    deliverableIds: campaign.lineItems.flatMap(({ deliverable }) =>
      deliverable && !deliverable.trackedLink ? [deliverable.id] : [],
    ),
  };
};

export const updateTrackedLinkDestination = async (
  deliverableId: string,
  destinationUrl: string,
) => {
  const result = await db.trackedLink.updateMany({
    where: { deliverableId },
    data: { destinationUrl },
  });
  return result.count;
};

export const deleteTrackedLink = async (deliverableId: string) => {
  const link = await db.trackedLink.findFirst({
    where: { deliverableId },
    select: { id: true },
  });
  if (!link) return 0;
  const [, result] = await db.$transaction([
    db.trackedLinkDailyClicks.deleteMany({ where: { trackedLinkId: link.id } }),
    db.trackedLink.deleteMany({ where: { id: link.id } }),
  ]);
  return result.count;
};

export const resetTrackedLinkClicks = async (deliverableId: string) => {
  const link = await db.trackedLink.findFirst({
    where: { deliverableId },
    select: { id: true },
  });
  if (!link) return 0;
  const [, result] = await db.$transaction([
    db.trackedLinkDailyClicks.deleteMany({ where: { trackedLinkId: link.id } }),
    db.trackedLink.updateMany({
      where: { id: link.id },
      data: { clickCount: 0, filteredClickCount: 0 },
    }),
  ]);
  return result.count;
};
