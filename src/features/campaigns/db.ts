import { isCampaignLocked } from "@/features/campaigns/lock";
import {
  type CreateCampaignInput,
  formatCampaignDateInput,
  parseCampaignDate,
  type UpdateCampaignInput,
} from "@/features/campaigns/schema";
import type { CampaignStatus } from "@/features/campaigns/status";
import { tableCreatorSelect } from "@/features/campaigns/table-creators";
import { creatorVatSelect } from "@/features/self-billed-invoices/vat-treatment";
import type { Prisma } from "@/generated/prisma/client";
import { toCents } from "@/lib/money";
import { db } from "@/lib/prisma";

export const notArchivedCampaign = {
  OR: [{ archivedAt: null }, { archivedAt: { isSet: false } }],
} satisfies Prisma.CampaignWhereInput;

export const getRecentCampaigns = async (
  take: number = 5,
  statuses?: CampaignStatus[],
) => {
  return await db.campaign.findMany({
    where: {
      ...notArchivedCampaign,
      ...(statuses && statuses.length > 0 && { status: { in: statuses } }),
    },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      name: true,
      status: true,
      createdAt: true,
      brand: { select: { organization: { select: { name: true } } } },
    },
  });
};

/** Admin campaigns table: everything needed to derive waiting-on, last activity, and total. */
export const getCampaignsForAdminTable = async () => {
  return await db.campaign.findMany({
    select: {
      id: true,
      name: true,
      status: true,
      currency: true,
      platformFeeAmount: true,
      createdAt: true,
      updatedAt: true,
      archivedAt: true,
      brandId: true,
      brand: { select: { organization: { select: { name: true } } } },
      lineItems: {
        select: {
          amount: true,
          updatedAt: true,
          creator: { select: tableCreatorSelect },
          deliverable: { select: { status: true, updatedAt: true } },
          payouts: {
            select: {
              stripeTransferId: true,
              stripeTransferAmount: true,
              transferAmountReversed: true,
              selfBillingStatus: true,
              updatedAt: true,
            },
            orderBy: { createdAt: "desc" },
          },
        },
      },
      invoices: {
        select: {
          stripeInvoiceStatus: true,
          fundsAvailableAt: true,
          amountRefunded: true,
          amountCredited: true,
          updatedAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
    orderBy: { createdAt: "desc" },
    take: 1000,
  });
};

type LastActivityInput = {
  updatedAt: Date;
  lineItems: {
    updatedAt: Date;
    deliverable: { updatedAt: Date } | null;
    payouts: { updatedAt: Date }[];
  }[];
  invoices: { updatedAt: Date }[];
};

/** Most recent touch across the campaign, its line items, deliverables, payouts, and latest invoice. */
export function deriveCampaignLastActivity(campaign: LastActivityInput): Date {
  const timestamps = [
    campaign.updatedAt,
    ...campaign.lineItems.flatMap((li) => [
      li.updatedAt,
      ...(li.deliverable ? [li.deliverable.updatedAt] : []),
      ...li.payouts.map((p) => p.updatedAt),
    ]),
    ...campaign.invoices.map((invoice) => invoice.updatedAt),
  ];
  return new Date(Math.max(...timestamps.map((t) => t.getTime())));
}

export const getAdminCampaignById = async (id: string) => {
  return await db.campaign.findUnique({ where: { id } });
};

export const getCampaignWithBrand = async (id: string) => {
  return await db.campaign.findUnique({
    where: { id },
    include: { brand: true },
  });
};

export const getCampaignWithBrandAndLineItems = async (id: string) => {
  return await db.campaign.findUnique({
    where: { id },
    include: {
      brand: { include: { organization: true } },
      lineItems: true,
    },
  });
};

export const getCampaignForActivation = async (id: string) => {
  return await db.campaign.findUnique({
    where: { id },
    include: {
      brand: { include: { organization: true } },
      lineItems: {
        include: { creator: { include: { organization: true } } },
      },
    },
  });
};

export const getCampaignForPayoutSeeding = async (id: string) => {
  return await db.campaign.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      currency: true,
      lineItems: { select: { id: true } },
    },
  });
};

export const getCampaignWithInvoicesAndPayouts = async (id: string) => {
  return await db.campaign.findUnique({
    where: { id },
    include: { invoices: true, payouts: true },
  });
};

export const setCampaignArchivedAt = async (
  id: string,
  archivedAt: Date | null,
  expectedArchivedAt?: Date,
) => {
  const result = await db.campaign.updateMany({
    where: {
      id,
      status: { not: "draft" },
      ...(archivedAt
        ? notArchivedCampaign
        : { archivedAt: expectedArchivedAt }),
    },
    data: { archivedAt },
  });
  return result.count;
};

export const deleteCampaignById = async (id: string) => {
  await db.campaign.delete({ where: { id } });
};

export const ACTIVATION_CLAIM_TTL_MS = 10 * 60 * 1000;

const isClaimFresh = (startedAt: Date | null | undefined, now: Date) =>
  Boolean(startedAt) &&
  now.getTime() - (startedAt as Date).getTime() < ACTIVATION_CLAIM_TTL_MS;

export const isActivationInFlight = (
  campaign: { activationStartedAt?: Date | null },
  now: Date = new Date(),
) => isClaimFresh(campaign.activationStartedAt, now);

export const isInvoiceWriteInFlight = (
  campaign: { invoiceWriteStartedAt?: Date | null },
  now: Date = new Date(),
) => isClaimFresh(campaign.invoiceWriteStartedAt, now);

const claimFree = (
  field: "activationStartedAt" | "invoiceWriteStartedAt",
  claimedAt: Date,
): Prisma.CampaignWhereInput => {
  const staleBefore = new Date(claimedAt.getTime() - ACTIVATION_CLAIM_TTL_MS);
  return {
    OR: [
      { [field]: null },
      { [field]: { isSet: false } },
      { [field]: { lt: staleBefore } },
    ],
  };
};

/** Atomically claims a draft campaign for activation; returns rows changed. Refused while a draft save holds the invoice. A claim older than the TTL counts as abandoned. */
export const claimCampaignActivation = async (id: string, claimedAt: Date) => {
  const result = await db.campaign.updateMany({
    where: {
      id,
      status: "draft",
      AND: [
        claimFree("activationStartedAt", claimedAt),
        claimFree("invoiceWriteStartedAt", claimedAt),
      ],
    },
    data: { activationStartedAt: claimedAt },
  });
  return result.count;
};

/** Releases only the caller's own claim, so a newer claim by another request survives. */
export const releaseCampaignActivation = async (
  id: string,
  claimedAt: Date,
) => {
  await db.campaign.updateMany({
    where: { id, activationStartedAt: claimedAt },
    data: { activationStartedAt: null },
  });
};

const mongoDate = (date: Date) => ({ $date: date.toISOString() });

const rawClaimFree = (
  field: "activationStartedAt" | "invoiceWriteStartedAt",
  claimedAt: Date,
) => ({
  $or: [
    { [field]: null },
    {
      [field]: {
        $lt: mongoDate(new Date(claimedAt.getTime() - ACTIVATION_CLAIM_TTL_MS)),
      },
    },
  ],
});

async function updateCampaignClaimRaw(
  filter: Prisma.InputJsonObject,
  invoiceWriteStartedAt: Date | null,
): Promise<number> {
  const result = (await db.$runCommandRaw({
    update: "campaign",
    updates: [
      {
        q: filter,
        u: {
          $set: {
            invoiceWriteStartedAt: invoiceWriteStartedAt
              ? mongoDate(invoiceWriteStartedAt)
              : null,
          },
        },
      },
    ],
  })) as { n?: number };
  return result.n ?? 0;
}

/**
 * Atomically claims the campaign's Stripe invoice for a draft save (`draft`)
 * or an invoice retry (`issued`); returns rows changed. A draft save is also
 * refused while an activation holds the campaign, so the two never write the
 * same Stripe draft at once. A claim older than the TTL counts as abandoned.
 * The claim is a lock, not an edit, so it leaves `updatedAt` as it is.
 */
export const claimCampaignInvoiceWrite = async (
  id: string,
  stage: "draft" | "issued",
  claimedAt: Date,
) =>
  await updateCampaignClaimRaw(
    {
      _id: { $oid: id },
      $and: [
        stage === "draft"
          ? {
              status: "draft",
              ...rawClaimFree("activationStartedAt", claimedAt),
            }
          : { status: { $ne: "draft" } },
        rawClaimFree("invoiceWriteStartedAt", claimedAt),
      ],
    },
    claimedAt,
  );

/** Releases only the caller's own invoice write claim, leaving `updatedAt` as it is. */
export const releaseCampaignInvoiceWrite = async (
  id: string,
  claimedAt: Date,
) => {
  await updateCampaignClaimRaw(
    { _id: { $oid: id }, invoiceWriteStartedAt: mongoDate(claimedAt) },
    null,
  );
};

/** Atomic status flip guarded on the current status; returns rows changed. */
export const flipCampaignStatus = async (
  id: string,
  fromStatus: CampaignStatus,
  toStatus: CampaignStatus,
) => {
  const data: Prisma.CampaignUpdateManyMutationInput = { status: toStatus };
  if (toStatus === "active") {
    data.activatedAt = new Date();
    data.activationStartedAt = null;
  }
  if (toStatus === "completed") data.completedAt = new Date();
  if (toStatus === "cancelled") data.cancelledAt = new Date();
  const result = await db.campaign.updateMany({
    where: { id, status: fromStatus },
    data,
  });
  return result.count;
};

/**
 * Everything `reconcileCampaign` needs in one read: campaign status plus, per
 * line item, the deliverable status (gates release + completion), the creator's
 * payout mode (auto vs manual), and the line item's payouts with their transfer
 * id (so already-released payouts are skipped).
 */
export const getCampaignReconciliationContext = async (campaignId: string) => {
  return await db.campaign.findUnique({
    where: { id: campaignId },
    select: {
      status: true,
      archivedAt: true,
      lineItems: {
        select: {
          deliverable: { select: { status: true } },
          creator: { select: { payoutMode: true } },
          payouts: {
            select: {
              id: true,
              stripeTransferId: true,
              stripeTransferAmount: true,
              transferAmountReversed: true,
            },
          },
        },
      },
    },
  });
};

export const getCampaignLineItemsForInvoiceTotals = async (
  campaignId: string,
) => {
  return await db.campaign.findUnique({
    where: { id: campaignId },
    select: {
      platformFeeAmount: true,
      lineItems: {
        select: {
          amount: true,
          creator: { select: creatorVatSelect },
        },
      },
    },
  });
};

export const getCampaignForDraftInvoice = async (id: string) => {
  return await db.campaign.findUnique({
    where: { id },
    select: {
      id: true,
      brandId: true,
      currency: true,
      name: true,
      referenceId: true,
      platformFeeAmount: true,
      paymentTermsDays: true,
      platformFeePercent: true,
      status: true,
      archivedAt: true,
      activationStartedAt: true,
      invoiceWriteStartedAt: true,
      destinationUrl: true,
      brand: {
        select: {
          stripeCustomerId: true,
          billingAddress: true,
          taxId: true,
          paymentTerms: true,
        },
      },
      lineItems: {
        select: {
          amount: true,
          creatorId: true,
          creator: { select: creatorVatSelect },
        },
      },
    },
  });
};

export type DraftInvoiceCampaign = NonNullable<
  Awaited<ReturnType<typeof getCampaignForDraftInvoice>>
>;

export const getAdminCampaignWithRelations = async (id: string) => {
  return await db.campaign.findUnique({
    where: { id },
    include: {
      brand: { include: { organization: true } },
      lineItems: {
        include: {
          creator: { include: { organization: true } },
          deliverable: {
            select: {
              id: true,
              status: true,
              description: true,
              createdAt: true,
              updatedAt: true,
              trackedLink: {
                select: {
                  slug: true,
                  destinationUrl: true,
                  clickCount: true,
                  filteredClickCount: true,
                },
              },
              approvedAt: true,
              channelId: true,
              publishedUrl: true,
              publishedAt: true,
              deadline: true,
              channel: { select: { platform: true, handle: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
};

export const createCampaign = async (
  brandId: string,
  data: CreateCampaignInput,
) => {
  const { lineItems, ...campaignData } = data;

  // Snapshot the brand's current currency onto the campaign at creation
  // time so historical campaigns remain readable if the brand's currency
  // preference later changes.
  const brand = await db.brand.findUniqueOrThrow({
    where: { id: brandId },
    select: { currency: true },
  });

  return await db.campaign.create({
    data: {
      name: campaignData.name,
      brief: campaignData.brief,
      internalNotes: campaignData.internalNotes,
      referenceId: campaignData.referenceId,
      status: campaignData.status ?? "draft",
      currency: brand.currency,
      brandId,
      ...(typeof campaignData.platformFeeAmount === "number" && {
        platformFeeAmount: toCents(campaignData.platformFeeAmount),
      }),
      ...(typeof campaignData.platformFeePercent === "number" && {
        platformFeePercent: campaignData.platformFeePercent,
      }),
      ...(typeof campaignData.paymentTermsDays === "number" && {
        paymentTermsDays: campaignData.paymentTermsDays,
      }),
      ...(campaignData.targetDate !== undefined && {
        targetDate: parseCampaignDate(campaignData.targetDate),
      }),
      ...(lineItems &&
        lineItems.length > 0 && {
          lineItems: {
            create: lineItems.map((item) => ({
              description: item.description ?? "",
              amount: toCents(item.amount),
              creatorId: item.creatorId,
              deliverable: { create: { description: "" } },
            })),
          },
        }),
    },
    include: {
      brand: { include: { organization: true } },
      lineItems: true,
    },
  });
};

const normalizedBrief = (brief: string | null | undefined) =>
  (brief ?? "").trim();

/**
 * Compares against the stored values instead of checking which keys are
 * present, so a client that resends unchanged fields with a notes edit is
 * still accepted.
 */
const changesDate = (
  incoming: string | null | undefined,
  stored: Date | null | undefined,
) =>
  incoming !== undefined &&
  (incoming || null) !== (stored ? formatCampaignDateInput(stored) : null);

const changesMoreThanNotes = (
  existing: {
    name: string;
    brief: string | null;
    brandId: string;
    targetDate?: Date | null;
    destinationUrl?: string | null;
  },
  brandId: string,
  data: UpdateCampaignInput,
) =>
  brandId !== existing.brandId ||
  (data.name !== undefined && data.name !== existing.name) ||
  (data.brief !== undefined &&
    normalizedBrief(data.brief) !== normalizedBrief(existing.brief)) ||
  data.referenceId !== undefined ||
  data.lineItems !== undefined ||
  data.platformFeeAmount !== undefined ||
  data.platformFeePercent !== undefined ||
  data.paymentTermsDays !== undefined ||
  changesDate(data.targetDate, existing.targetDate) ||
  (data.destinationUrl !== undefined &&
    data.destinationUrl !== (existing.destinationUrl ?? null));

export const getCampaignLineItemIds = async (campaignId: string) => {
  // biome-ignore lint/plugin/no-unbounded-find-many: line items of one campaign
  return await db.campaignLineItem.findMany({
    where: { campaignId },
    select: { id: true },
  });
};

/** True when the edit names a line item id the campaign does not own. */
export const hasForeignLineItem = (
  owned: { id: string }[],
  data: UpdateCampaignInput,
) => {
  if (data.lineItems === undefined) return false;
  const ownedIds = new Set(owned.map((item) => item.id));
  return data.lineItems.some((item) => item.id && !ownedIds.has(item.id));
};

export const updateCampaign = async (
  id: string,
  brandId: string,
  data: UpdateCampaignInput,
) => {
  const existing = await db.campaign.findUnique({
    where: { id },
    include: { lineItems: { select: { id: true } } },
  });
  if (!existing) return { kind: "not_found" as const };

  if (existing.status === "draft" && isActivationInFlight(existing)) {
    return { kind: "activating" as const };
  }

  if (
    isCampaignLocked(existing) &&
    changesMoreThanNotes(existing, brandId, data)
  ) {
    return { kind: "campaign_locked" as const };
  }

  // Non-draft campaigns are locked: the brand has already been invoiced, so
  // any mutation that affects the invoice (line items, platform fee,
  // reference ID) must be blocked. Name, brief, and internal notes stay
  // writable.
  const touchesLockedFields =
    data.referenceId !== undefined ||
    data.lineItems !== undefined ||
    data.platformFeeAmount !== undefined ||
    data.platformFeePercent !== undefined ||
    data.paymentTermsDays !== undefined;
  if (touchesLockedFields && existing.status !== "draft") {
    return { kind: "locked" as const };
  }

  // The brand is only editable while the campaign is a draft: once invoiced,
  // moving the campaign would detach it from the brand it was billed to.
  const brandChanged = brandId !== existing.brandId;
  let targetBrandCurrency: string | undefined;
  if (brandChanged) {
    if (existing.status !== "draft") {
      return { kind: "brand_locked" as const };
    }
    const targetBrand = await db.brand.findUnique({
      where: { id: brandId },
      select: { id: true, currency: true },
    });
    if (!targetBrand) {
      return { kind: "brand_not_found" as const };
    }
    targetBrandCurrency = targetBrand.currency;
  }

  if (hasForeignLineItem(existing.lineItems, data)) {
    return { kind: "line_item_not_in_campaign" as const };
  }

  const operations: Prisma.PrismaPromise<unknown>[] = [];

  // Scalar field updates on Campaign.
  const scalarData: Record<string, unknown> = {};
  if (brandChanged) {
    scalarData.brandId = brandId;
    // The campaign's currency is normally snapshotted once at creation and
    // never mutated, but a brand switch must re-snapshot it: the new brand's
    // Stripe draft invoice (created by the caller before this DB write) is
    // already denominated in the new brand's currency.
    scalarData.currency = targetBrandCurrency;
  }
  if (data.name !== undefined) scalarData.name = data.name;
  if (data.brief !== undefined) scalarData.brief = data.brief;
  if (data.internalNotes !== undefined) {
    scalarData.internalNotes = data.internalNotes;
  }
  if (data.referenceId !== undefined) scalarData.referenceId = data.referenceId;
  if (typeof data.platformFeeAmount === "number") {
    scalarData.platformFeeAmount = toCents(data.platformFeeAmount);
  }
  if (data.platformFeePercent !== undefined) {
    scalarData.platformFeePercent = data.platformFeePercent;
  }
  if (data.paymentTermsDays !== undefined) {
    scalarData.paymentTermsDays = data.paymentTermsDays;
  }
  if (data.targetDate !== undefined) {
    scalarData.targetDate = parseCampaignDate(data.targetDate);
  }
  if (data.destinationUrl !== undefined) {
    scalarData.destinationUrl = data.destinationUrl;
  }
  if (Object.keys(scalarData).length > 0) {
    operations.push(db.campaign.update({ where: { id }, data: scalarData }));
  }

  // Line items reconciliation: snapshot replaces the existing set.
  if (data.lineItems !== undefined) {
    const incoming = data.lineItems;
    const incomingIds = new Set(
      incoming.filter((li) => li.id !== undefined).map((li) => li.id as string),
    );
    const existingIds = existing.lineItems.map((li) => li.id);

    // Delete rows the client no longer references.
    for (const existingId of existingIds) {
      if (!incomingIds.has(existingId)) {
        operations.push(
          db.campaignLineItem.delete({ where: { id: existingId } }),
        );
      }
    }

    // Upsert remaining rows.
    for (const li of incoming) {
      if (li.id) {
        operations.push(
          db.campaignLineItem.update({
            where: { id: li.id, campaignId: id },
            data: {
              description: li.description ?? "",
              amount: toCents(li.amount),
              creatorId: li.creatorId,
            },
          }),
        );
      } else {
        operations.push(
          db.campaignLineItem.create({
            data: {
              campaignId: id,
              description: li.description ?? "",
              amount: toCents(li.amount),
              creatorId: li.creatorId,
              deliverable: { create: { description: "" } },
            },
          }),
        );
      }
    }
  }

  if (operations.length > 0) {
    await db.$transaction(operations);
  }

  const campaign = await db.campaign.findUniqueOrThrow({
    where: { id },
    include: { brand: { include: { organization: true } } },
  });
  return { kind: "updated" as const, campaign };
};

/** Deletes a draft campaign only while it is still a draft; returns null when none matched. */
export const deleteCampaign = async (id: string, brandId: string) => {
  const existing = await db.campaign.findFirst({
    where: { id, brandId, status: "draft" },
  });
  if (!existing) return null;

  const deleted = await db.campaign.deleteMany({
    where: { id, brandId, status: "draft" },
  });
  return deleted.count === 1 ? existing : null;
};
