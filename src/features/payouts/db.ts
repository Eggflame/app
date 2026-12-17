import { notArchivedCampaign } from "@/features/campaigns/db";
import { grossCents } from "@/features/campaigns/invoice-totals";
import {
  releaseBlockers,
  storedInvoiceAdjustments,
} from "@/features/payouts/eligibility";
import {
  isPayoutReleased,
  storedTransferFacts,
} from "@/features/payouts/transfer-state";
import {
  creatorVatSelect,
  deriveVatTreatment,
  isVatTreatment,
  type VatTreatment,
} from "@/features/self-billed-invoices/vat-treatment";
import { asCents, type Cents, sumCents } from "@/lib/money";
import { db } from "@/lib/prisma";

export type EnrichedPayout = {
  id: string;
  stripeTransferId: string | null;
  selfBillingStatus: "pending" | "issued" | "failed";
  createdAt: Date;
  campaign: { id: string; name: string };
  brand: { id: string; name: string; slug: string };
  creator: { id: string; name: string; slug: string };
  lineItem: {
    id: string;
    description: string;
    amount: Cents;
    deliverable: { status: string } | null;
  } | null;
  transfer: {
    id: string;
    amount: Cents;
    amountReversed: Cents | null;
    currency: string;
    created: Date;
  } | null;
  selfBilledInvoice: {
    hostedUrl: string | null;
    number: string | null;
  } | null;
};

const payoutInclude = {
  campaign: {
    select: {
      id: true,
      name: true,
      brand: {
        select: {
          id: true,
          organization: { select: { name: true, slug: true } },
        },
      },
    },
  },
  lineItem: {
    select: {
      id: true,
      description: true,
      amount: true,
      deliverable: { select: { status: true } },
      creator: {
        select: {
          id: true,
          stripeAccountId: true,
          organization: { select: { name: true, slug: true } },
        },
      },
    },
  },
  selfBilledInvoice: {
    select: {
      stripeInvoiceHostedUrl: true,
      stripeInvoiceNumber: true,
    },
  },
} as const;

/**
 * Campaign sub-select shared by the admin list (`getAllPayoutsForAdminList`)
 * and the admin detail (`getPayoutById`) shapes. Both need the same campaign
 * context (status, currency, fee, brand, line-item totals, latest invoice);
 * only their `lineItem`/`selfBilledInvoice` selects differ, so those stay inline.
 */
const adminPayoutCampaignSelect = {
  select: {
    id: true,
    name: true,
    status: true,
    archivedAt: true,
    currency: true,
    platformFeeAmount: true,
    brand: {
      select: {
        id: true,
        billingAddress: { select: { country: true } },
        organization: { select: { name: true, slug: true } },
      },
    },
    lineItems: {
      select: {
        id: true,
        amount: true,
        creator: { select: creatorVatSelect },
      },
    },
    invoices: {
      select: {
        id: true,
        fundsAvailableAt: true,
        stripeInvoiceStatus: true,
        stripeInvoicePaidAt: true,
        stripeInvoiceAmountDue: true,
        stripeInvoiceAmountPaid: true,
        stripeInvoiceTax: true,
        currency: true,
        amountRefunded: true,
        amountCredited: true,
      },
      orderBy: { createdAt: "desc" },
      take: 1,
    },
  },
} as const;

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  (error as { code?: unknown }).code === "P2002";

/**
 * Creates the payout for each line item that has none yet. A line item has at
 * most one payout: the partial unique index on `payout.lineItemId` refuses a
 * second one, so a concurrent activation that loses the insert reuses the
 * winner's payout. A pending payout left by a failed activation of this
 * campaign is reused, with its currency realigned in case the draft switched
 * brand since. Call only while the campaign is a draft.
 */
export async function ensurePayoutRecords(data: {
  campaignId: string;
  lineItemIds: string[];
  /** ISO 4217, snapshotted from `Campaign.currency`. */
  currency: string;
}) {
  await db.payout.updateMany({
    where: {
      campaignId: data.campaignId,
      lineItemId: { in: data.lineItemIds },
      OR: [{ stripeTransferId: null }, { stripeTransferId: { isSet: false } }],
      currency: { not: data.currency },
    },
    data: { currency: data.currency },
  });
  // biome-ignore lint/plugin/no-unbounded-find-many: one row per given line item
  const existing = await db.payout.findMany({
    where: { lineItemId: { in: data.lineItemIds } },
    select: { lineItemId: true },
  });
  const covered = new Set(existing.map((payout) => payout.lineItemId));
  const missing = data.lineItemIds.filter((id) => !covered.has(id));

  const created = await Promise.all(
    missing.map(async (lineItemId) => {
      try {
        // biome-ignore lint/plugin/no-db-call-in-loop: each create falls back on its own unique-index race
        await db.payout.create({
          data: {
            campaignId: data.campaignId,
            lineItemId,
            currency: data.currency,
          },
        });
        return true;
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        // biome-ignore lint/plugin/no-db-call-in-loop: each create falls back on its own unique-index race
        const winner = await db.payout.findFirst({ where: { lineItemId } });
        if (!winner) throw error;
        return false;
      }
    }),
  );
  return created.filter(Boolean).length;
}

export async function getPayoutsByCampaignId(campaignId: string) {
  // biome-ignore lint/plugin/no-unbounded-find-many: payouts of one campaign
  return await db.payout.findMany({
    where: { campaignId },
    include: payoutInclude,
    orderBy: { createdAt: "desc" },
  });
}

/** Per-payout admin list shape; eagerly loads everything needed to avoid N+1 follow-up queries. */
export async function getAllPayoutsForAdminList() {
  return await db.payout.findMany({
    include: {
      campaign: adminPayoutCampaignSelect,
      lineItem: {
        select: {
          id: true,
          description: true,
          amount: true,
          deliverable: { select: { status: true } },
          creator: {
            select: {
              id: true,
              currency: true,
              organization: { select: { name: true, slug: true } },
            },
          },
        },
      },
      selfBilledInvoice: {
        select: {
          stripeInvoiceId: true,
          stripeInvoiceNumber: true,
          stripeInvoiceHostedUrl: true,
          stripeInvoicePdf: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 1000,
  });
}

export async function getPayoutSelfBillingState(payoutId: string) {
  return await db.payout.findUnique({
    where: { id: payoutId },
    select: {
      selfBillingStatus: true,
      stripeTransferId: true,
      stripeTransferAmount: true,
      transferAmountReversed: true,
    },
  });
}

/**
 * Creator display names and campaign id keyed by payout id, for bulk-release
 * result messages and the post-release reconcile.
 */
export async function getPayoutCreatorLabels(ids: string[]) {
  // biome-ignore lint/plugin/no-unbounded-find-many: one row per given id
  return await db.payout.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      campaignId: true,
      lineItem: {
        select: {
          creator: { select: { organization: { select: { name: true } } } },
        },
      },
    },
  });
}

/** A payout's campaign, so a manual release can reconcile it afterwards. */
export async function getPayoutCampaign(payoutId: string) {
  const payout = await db.payout.findUnique({
    where: { id: payoutId },
    select: { campaign: { select: { id: true } } },
  });
  return payout?.campaign ?? null;
}

export async function getPayoutForRelease(payoutId: string) {
  return await db.payout.findUnique({
    where: { id: payoutId },
    include: {
      lineItem: {
        include: {
          creator: { include: { organization: true } },
          deliverable: { select: { status: true } },
        },
      },
      campaign: {
        include: {
          invoices: {
            where: { stripeInvoiceStatus: "paid" },
            select: {
              stripeInvoiceStatus: true,
              fundsAvailableAt: true,
              amountRefunded: true,
              amountCredited: true,
            },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      },
      selfBilledInvoice: true,
    },
  });
}

export async function getPayoutForIssuance(payoutId: string) {
  return await db.payout.findUnique({
    where: { id: payoutId },
    include: {
      lineItem: {
        include: { creator: { include: { organization: true } } },
      },
      campaign: true,
    },
  });
}

/**
 * Campaigns holding an unreleased auto-mode payout whose brand-invoice funds
 * have landed on the platform balance. Drives the `balance.available` sweep,
 * which carries no invoice reference of its own. Cancelled and archived
 * campaigns are locked, so the sweep skips them.
 */
export async function getCampaignIdsWithAvailableFunds() {
  // biome-ignore lint/plugin/no-unbounded-find-many: the sweep needs every payout not yet transferred
  const payouts = await db.payout.findMany({
    where: {
      // A payout that never carried a transfer has no `stripeTransferId` field
      // at all, and MongoDB tells missing apart from null.
      OR: [{ stripeTransferId: null }, { stripeTransferId: { isSet: false } }],
      // biome-ignore lint/plugin/no-relation-filter-without-foreign-key: money path, slow available-funds sweep (#1027)
      lineItem: { is: { creator: { is: { payoutMode: "auto" } } } },
      // biome-ignore lint/plugin/no-relation-filter-without-foreign-key: money path, slow available-funds sweep (#1027)
      campaign: {
        is: {
          status: { not: "cancelled" },
          ...notArchivedCampaign,
          invoices: { some: { stripeInvoiceStatus: "paid" } },
        },
      },
    },
    select: { campaignId: true },
  });
  return [...new Set(payouts.map((p) => p.campaignId))];
}

export async function countPayoutsByCampaignId(campaignId: string) {
  return await db.payout.count({ where: { campaignId } });
}

/**
 * Removes the campaign's payouts that never reached Stripe. A payout with a
 * recorded transfer attempt stays: its Transfer may exist on Stripe without a
 * row to say so, and activation reuses the payout, so the release retry can
 * still adopt that Transfer instead of sending a second one.
 */
export async function deletePayoutsByCampaignId(campaignId: string) {
  await db.payout.deleteMany({
    where: {
      campaignId,
      // A payout that never carried a transfer has no `stripeTransferId` field
      // at all, and MongoDB tells missing apart from null.
      AND: [
        {
          OR: [
            { stripeTransferId: null },
            { stripeTransferId: { isSet: false } },
          ],
        },
        {
          OR: [
            { transferAttemptedAt: null },
            { transferAttemptedAt: { isSet: false } },
          ],
        },
      ],
    },
  });
}

export async function getPayoutsWithUnrecordedTransferAttempt(
  campaignId: string,
) {
  // biome-ignore lint/plugin/no-unbounded-find-many: payouts of one campaign
  const payouts = await db.payout.findMany({
    where: { campaignId },
    select: {
      id: true,
      stripeTransferId: true,
      transferAttemptedAt: true,
      lineItem: {
        select: { creator: { select: { stripeAccountId: true } } },
      },
    },
  });
  return payouts.flatMap(
    ({ transferAttemptedAt, stripeTransferId, ...rest }) =>
      transferAttemptedAt && !stripeTransferId
        ? [{ ...rest, transferAttemptedAt }]
        : [],
  );
}

export async function hasReleasedPayoutForCampaign(campaignId: string) {
  // biome-ignore lint/plugin/no-unbounded-find-many: payouts of one campaign
  const payouts = await db.payout.findMany({
    where: { campaignId },
    select: {
      stripeTransferId: true,
      stripeTransferAmount: true,
      transferAmountReversed: true,
    },
  });
  return payouts.some((payout) =>
    isPayoutReleased(storedTransferFacts(payout)),
  );
}

export async function getPayoutById(id: string) {
  return await db.payout.findUnique({
    where: { id },
    include: {
      campaign: adminPayoutCampaignSelect,
      lineItem: {
        select: {
          id: true,
          description: true,
          amount: true,
          deliverable: { select: { status: true } },
          creator: {
            select: {
              id: true,
              organizationId: true,
              stripeAccountId: true,
              currency: true,
              organization: { select: { name: true, slug: true } },
              ...creatorVatSelect,
            },
          },
        },
      },
      selfBilledInvoice: {
        select: {
          stripeInvoiceId: true,
          stripeInvoiceNumber: true,
          stripeInvoiceStatus: true,
          stripeInvoiceHostedUrl: true,
          stripeInvoicePdf: true,
          stripeInvoicePaidAt: true,
          stripeInvoiceAmount: true,
          stripeInvoiceCurrency: true,
          stripeInvoiceTax: true,
        },
      },
    },
  });
}

/**
 * Counts only payouts `releaseBlockers` lets an admin release now: approved,
 * a paid and unadjusted brand invoice (the latest paid one, as the release
 * reads), and an amount above 0. This matches the payouts list's `Pending`
 * status.
 *
 * Cancelled and archived campaigns are skipped: their payouts cannot be
 * released. Totals are gross, so Dutch VAT creators count 21% extra, the
 * amount the transfer takes from the Stripe balance.
 *
 * Totals are bucketed by currency since payouts span EUR/USD/etc.; the queue
 * row picks the largest bucket and notes "+N more in other currencies", and
 * the balance section below it uses the full per-currency breakdown.
 */
export async function getPendingPayoutsSummary() {
  // biome-ignore lint/plugin/no-unbounded-find-many: the sweep needs every payout not yet transferred
  const candidates = await db.payout.findMany({
    where: {
      // A payout that never carried a transfer has no `stripeTransferId` field
      // at all, and MongoDB tells missing apart from null.
      OR: [{ stripeTransferId: null }, { stripeTransferId: { isSet: false } }],
      // biome-ignore lint/plugin/no-relation-filter-without-foreign-key: money path, slow pending payouts summary (#1027)
      campaign: {
        is: {
          status: { not: "cancelled" },
          ...notArchivedCampaign,
          invoices: { some: { stripeInvoiceStatus: "paid" } },
        },
      },
    },
    select: {
      currency: true,
      lineItem: {
        select: {
          amount: true,
          deliverable: { select: { status: true } },
          creator: { select: creatorVatSelect },
        },
      },
      campaign: {
        select: {
          invoices: {
            where: { stripeInvoiceStatus: "paid" },
            select: {
              stripeInvoiceStatus: true,
              fundsAvailableAt: true,
              amountRefunded: true,
              amountCredited: true,
            },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      },
    },
  });
  const pending = candidates.filter(
    (p) =>
      releaseBlockers({
        // biome-ignore lint/plugin/no-relation-filter-without-foreign-key: a releaseBlockers argument, not a database filter
        payout: { stripeTransferId: null },
        invoice: p.campaign.invoices[0]
          ? {
              ...p.campaign.invoices[0],
              ...storedInvoiceAdjustments(p.campaign.invoices[0]),
            }
          : null,
        deliverable: p.lineItem?.deliverable ?? null,
        lineItem: p.lineItem ? { amount: asCents(p.lineItem.amount) } : null,
      }).length === 0,
  );

  const totalsByCurrency = new Map<string, Cents>();
  for (const p of pending) {
    const c = (p.currency || "EUR").toUpperCase();
    totalsByCurrency.set(
      c,
      sumCents(
        totalsByCurrency.get(c) ?? sumCents(),
        grossCents(
          p.lineItem ? asCents(p.lineItem.amount) : sumCents(),
          deriveVatTreatment(p.lineItem?.creator ?? {}),
        ),
      ),
    );
  }
  let primaryCurrency = "EUR";
  let primaryTotal = sumCents();
  for (const [c, t] of totalsByCurrency) {
    if (t > primaryTotal) {
      primaryTotal = t;
      primaryCurrency = c;
    }
  }
  return {
    count: pending.length,
    total: primaryTotal,
    currency: primaryCurrency,
    otherCurrencies: totalsByCurrency.size > 1 ? totalsByCurrency.size - 1 : 0,
    /** Same totals, keyed by currency, for the home page's balance section. */
    totalsByCurrency: Object.fromEntries(totalsByCurrency),
  };
}

export async function getPayoutByTransferId(stripeTransferId: string) {
  return await db.payout.findFirst({
    where: { stripeTransferId },
  });
}

export async function getPayoutWithCampaignByTransferId(
  stripeTransferId: string,
) {
  return await db.payout.findFirst({
    where: { stripeTransferId },
    include: { campaign: { select: { id: true, name: true } } },
  });
}

export async function updatePayoutTransferReversal(
  id: string,
  data: { transferAmountReversed: Cents; transferReversedAt: Date | null },
) {
  return await db.payout.update({ where: { id }, data });
}

export async function updatePayoutTransfer(
  payoutId: string,
  stripeTransferId: string,
  transferFields?: {
    stripeTransferAmount: Cents;
    stripeTransferCurrency: string;
    stripeTransferCreatedAt: Date;
  },
  fxFields?: {
    creatorCurrency?: string | null;
    creatorCurrencyAmount?: Cents | null;
  },
): Promise<boolean> {
  try {
    await db.payout.update({
      where: { id: payoutId },
      data: {
        stripeTransferId,
        ...(transferFields && {
          stripeTransferAmount: transferFields.stripeTransferAmount,
          stripeTransferCurrency: transferFields.stripeTransferCurrency,
          stripeTransferCreatedAt: transferFields.stripeTransferCreatedAt,
        }),
        ...(fxFields && fxFields),
      },
    });
    return true;
  } catch (error) {
    if (isUniqueViolation(error)) return false;
    throw error;
  }
}

export async function getReleasedTransferTotalCents({
  campaignId,
  currency,
  excludePayoutId,
}: {
  campaignId: string;
  currency: string;
  excludePayoutId: string;
}): Promise<Cents> {
  const result = await db.payout.aggregate({
    where: {
      campaignId,
      id: { not: excludePayoutId },
      stripeTransferId: { not: null },
      stripeTransferCurrency: currency.toLowerCase(),
    },
    _sum: { stripeTransferAmount: true },
  });
  return asCents(result._sum.stripeTransferAmount) ?? sumCents();
}

export async function recordPayoutTransferAttempt(
  payoutId: string,
): Promise<void> {
  await db.payout.updateMany({
    where: {
      id: payoutId,
      OR: [
        { transferAttemptedAt: null },
        { transferAttemptedAt: { isSet: false } },
      ],
    },
    data: { transferAttemptedAt: new Date() },
  });
  await db.payout.updateMany({
    where: {
      id: payoutId,
      OR: [
        { transferKeyUsedAt: null },
        { transferKeyUsedAt: { isSet: false } },
      ],
    },
    data: { transferKeyUsedAt: new Date() },
  });
}

export async function recordPayoutTransferRefusal(
  payoutId: string,
  seenRefusals: number,
): Promise<void> {
  await db.payout.updateMany({
    where: {
      id: payoutId,
      ...(seenRefusals === 0
        ? {
            OR: [
              { transferRefusals: null },
              { transferRefusals: { isSet: false } },
            ],
          }
        : { transferRefusals: seenRefusals }),
    },
    data: { transferRefusals: seenRefusals + 1, transferKeyUsedAt: null },
  });
}

export async function claimPayoutTransfer(
  payoutId: string,
  stripeTransferId: string,
  transferFields: {
    stripeTransferAmount: Cents;
    stripeTransferCurrency: string;
    stripeTransferCreatedAt: Date;
  },
  fxFields: {
    creatorCurrency: string | null;
    creatorCurrencyAmount: Cents | null;
  },
  vatTreatmentOverride?: VatTreatment,
): Promise<boolean> {
  if (
    vatTreatmentOverride !== undefined &&
    !isVatTreatment(vatTreatmentOverride)
  ) {
    throw new Error(`"${vatTreatmentOverride}" is not a VAT treatment`);
  }
  try {
    const { count } = await db.payout.updateMany({
      where: {
        id: payoutId,
        OR: [
          { stripeTransferId: null },
          { stripeTransferId: { isSet: false } },
        ],
      },
      data: {
        stripeTransferId,
        ...transferFields,
        ...fxFields,
        ...(vatTreatmentOverride && { vatTreatmentOverride }),
      },
    });
    return count > 0;
  } catch (error) {
    if (isUniqueViolation(error)) return false;
    throw error;
  }
}

export async function releasePayoutTransferClaim(
  payoutId: string,
  stripeTransferId: string,
) {
  await db.payout.updateMany({
    where: { id: payoutId, stripeTransferId },
    data: {
      stripeTransferId: null,
      stripeTransferAmount: null,
      stripeTransferCurrency: null,
      stripeTransferCreatedAt: null,
      creatorCurrency: null,
      creatorCurrencyAmount: null,
      vatTreatmentOverride: null,
    },
  });
}

export async function setPayoutCreatorSettlement(
  payoutId: string,
  fxFields: { creatorCurrency: string; creatorCurrencyAmount: Cents },
) {
  return await db.payout.update({
    where: { id: payoutId },
    data: fxFields,
  });
}

export async function setPayoutSelfBillingStatus(
  payoutId: string,
  status: "pending" | "issued" | "failed",
) {
  return await db.payout.update({
    where: { id: payoutId },
    data: { selfBillingStatus: status },
  });
}

export async function updatePayoutStripeFields(
  id: string,
  data: {
    stripeTransferAmount?: Cents | null;
    stripeTransferCurrency?: string | null;
    stripeTransferCreatedAt?: Date | null;
  },
) {
  return await db.payout.update({
    where: { id },
    data,
  });
}

export function toEnrichedPayout(
  payout: NonNullable<
    Awaited<ReturnType<typeof getPayoutsByCampaignId>>
  >[number],
): EnrichedPayout {
  const creator = payout.lineItem?.creator;
  if (!creator) {
    throw new Error(`Payout ${payout.id} has no creator linked via line item`);
  }

  return {
    id: payout.id,
    stripeTransferId: payout.stripeTransferId,
    selfBillingStatus: payout.selfBillingStatus,
    createdAt: payout.createdAt,
    campaign: { id: payout.campaign.id, name: payout.campaign.name },
    brand: payout.campaign.brand
      ? {
          id: payout.campaign.brand.id,
          name: payout.campaign.brand.organization.name,
          slug: payout.campaign.brand.organization.slug,
        }
      : { id: "", name: "", slug: "" },
    creator: {
      id: creator.id,
      name: creator.organization.name,
      slug: creator.organization.slug,
    },
    lineItem: payout.lineItem
      ? {
          id: payout.lineItem.id,
          description: payout.lineItem.description,
          amount: asCents(payout.lineItem.amount),
          deliverable: payout.lineItem.deliverable ?? null,
        }
      : null,
    transfer:
      payout.stripeTransferId && payout.stripeTransferAmount != null
        ? {
            id: payout.stripeTransferId,
            amount: asCents(payout.stripeTransferAmount),
            amountReversed: asCents(payout.transferAmountReversed),
            currency: payout.stripeTransferCurrency ?? payout.currency,
            created: payout.stripeTransferCreatedAt ?? payout.createdAt,
          }
        : null,
    selfBilledInvoice: payout.selfBilledInvoice
      ? {
          hostedUrl: payout.selfBilledInvoice.stripeInvoiceHostedUrl,
          number: payout.selfBilledInvoice.stripeInvoiceNumber,
        }
      : null,
  };
}

export function toEnrichedPayouts(
  payouts: NonNullable<Awaited<ReturnType<typeof getPayoutsByCampaignId>>>,
): EnrichedPayout[] {
  return payouts.map(toEnrichedPayout);
}

export const SELF_BILLING_CLAIM_TTL_MS = 10 * 60 * 1000;

/** Atomically claims a payout's self-billed invoice issuance; true when taken. A claim older than the TTL counts as abandoned. */
export async function claimPayoutSelfBilling(
  payoutId: string,
  claimedAt: Date,
): Promise<boolean> {
  const staleBefore = new Date(claimedAt.getTime() - SELF_BILLING_CLAIM_TTL_MS);
  const { count } = await db.payout.updateMany({
    where: {
      id: payoutId,
      OR: [
        { selfBillingStartedAt: null },
        { selfBillingStartedAt: { isSet: false } },
        { selfBillingStartedAt: { lt: staleBefore } },
      ],
    },
    data: { selfBillingStartedAt: claimedAt },
  });
  return count > 0;
}

/** Releases only the caller's own self-billing claim. */
export async function releasePayoutSelfBilling(
  payoutId: string,
  claimedAt: Date,
) {
  await db.payout.updateMany({
    where: { id: payoutId, selfBillingStartedAt: claimedAt },
    data: { selfBillingStartedAt: null },
  });
}
