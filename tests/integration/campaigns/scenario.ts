import { expect } from "vitest";
import {
  adminCreateCampaignAction,
  adminTransitionCampaignStatusAction,
} from "@/features/campaigns/actions/admin-campaign";
import { major } from "@/test/helpers";
import { prisma } from "../../helpers/db";
import {
  type SeedBrandOptions,
  type SeedCreatorOptions,
  seedBrand,
  seedCreatorWithVerifiedConnect,
} from "../../helpers/seed";
import { fake } from "../stripe";

export type DraftOptions = {
  amounts?: number[];
  platformFeeAmount?: number;
  brand?: Omit<SeedBrandOptions, "stripeCustomerId">;
  creator?: SeedCreatorOptions;
  payoutMode?: "auto" | "manual";
};

/** The campaign id the create and duplicate actions redirect to. */
export async function redirectedCampaignId(
  action: Promise<unknown>,
): Promise<string> {
  const error = await action.then(
    (result) => {
      throw new Error(`Expected a redirect, got ${JSON.stringify(result)}`);
    },
    (thrown: unknown) => thrown,
  );
  const digest = (error as { digest?: string }).digest ?? "";
  const id = /\/admin\/campaigns\/([0-9a-f]{24});/.exec(digest)?.[1];
  if (!id) throw error;
  return id;
}

/**
 * A draft campaign made through the create action, so it carries the Stripe
 * draft invoice a real draft has. Amounts are in major units, as the form
 * sends them.
 */
export async function draftCampaign({
  amounts = [500],
  platformFeeAmount,
  brand: brandOptions,
  creator: creatorOptions,
  payoutMode,
}: DraftOptions = {}) {
  const customerId = await fake.client.seedCustomer();
  const brand = await seedBrand({
    ...brandOptions,
    stripeCustomerId: customerId,
  });
  const creator = await seedCreatorWithVerifiedConnect(
    fake.client,
    creatorOptions,
  );
  if (payoutMode) {
    await prisma.creator.update({
      where: { id: creator.creatorId },
      data: { payoutMode },
    });
  }
  const campaignId = await redirectedCampaignId(
    adminCreateCampaignAction({
      brandId: brand.brandId,
      name: "Spring launch",
      platformFeeAmount:
        platformFeeAmount === undefined ? undefined : major(platformFeeAmount),
      lineItems: amounts.map((amount, index) => ({
        description: `Post ${index + 1}`,
        amount: major(amount),
        creatorId: creator.creatorId,
      })),
    }),
  );
  fake.services.clearTraffic();
  return { brand, creator, customerId, campaignId };
}

export async function activate(campaignId: string) {
  return await adminTransitionCampaignStatusAction({
    campaignId,
    newStatus: "active",
  });
}

export async function cancel(campaignId: string) {
  return await adminTransitionCampaignStatusAction({
    campaignId,
    newStatus: "cancelled",
  });
}

/** A campaign made and activated through the actions, its traffic cleared. */
export async function activeCampaign(options: DraftOptions = {}) {
  const draft = await draftCampaign(options);
  const result = await activate(draft.campaignId);
  expect(result?.data?.status).toBe("active");
  fake.services.clearTraffic();
  const invoice = await latestInvoice(draft.campaignId);
  return { ...draft, invoice };
}

export async function campaign(campaignId: string) {
  return await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } });
}

export async function latestInvoice(campaignId: string) {
  return await prisma.invoice.findFirstOrThrow({
    where: { campaignId },
    orderBy: { createdAt: "desc" },
  });
}

export async function payouts(campaignId: string) {
  return await prisma.payout.findMany({
    where: { campaignId },
    orderBy: { createdAt: "asc" },
  });
}

/** Every row a campaign transition can write, for asserting none changed. */
export async function campaignRows(campaignId: string) {
  return await prisma.campaign.findUniqueOrThrow({
    where: { id: campaignId },
    include: {
      lineItems: { include: { deliverable: true }, orderBy: { id: "asc" } },
      invoices: { orderBy: { id: "asc" } },
      payouts: { orderBy: { id: "asc" } },
    },
  });
}

/** The brand's invoices as the fake Stripe holds them. */
export function stripeInvoices(customerId: string) {
  return [...fake.services.stripe.store.invoices.values()].filter(
    (invoice) => invoice.customer === customerId,
  );
}

/** Invoices on Stripe the brand could still pay. */
export function payableStripeInvoices(customerId: string) {
  return stripeInvoices(customerId).filter(
    (invoice) => invoice.status === "open" || invoice.status === "paid",
  );
}

export function stripeWrites() {
  return fake.services.requests().filter((r) => !r.route.startsWith("GET "));
}

/** The JSON lines `captureLogs` read, as objects. */
export function logEntries(read: () => string): Record<string, unknown>[] {
  return read()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}
