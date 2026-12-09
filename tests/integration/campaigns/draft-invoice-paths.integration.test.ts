import { describe, expect, it } from "vitest";
import { getCampaignForDraftInvoice } from "@/features/campaigns/db";
import { ensureDraftInvoice } from "@/features/campaigns/draft-invoice";
import { BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE } from "@/features/campaigns/stripe-customer-gate";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { fake } from "../stripe";
import {
  draftCampaign,
  latestInvoice,
  stripeInvoices,
  stripeWrites,
} from "./scenario";

const AMSTERDAM = {
  line1: "Damrak 1",
  line2: null,
  city: "Amsterdam",
  state: null,
  postalCode: "1012 LG",
  country: "NL",
};

async function draftInvoiceCampaign(campaignId: string) {
  const loaded = await getCampaignForDraftInvoice(campaignId);
  if (!loaded) throw new Error("campaign missing");
  return loaded;
}

describe("the draft invoice of a Dutch brand", () => {
  it("adds 21% VAT on top of the total, from one shared tax rate, with no footer", async () => {
    const draft = await draftCampaign({
      amounts: [400],
      brand: { billingAddress: AMSTERDAM },
    });

    const [invoice] = stripeInvoices(draft.customerId);
    expect(invoice).toMatchObject({ status: "draft", footer: null });
    expect(invoice.default_tax_rates).toHaveLength(1);
    expect(await latestInvoice(draft.campaignId)).toMatchObject({
      stripeInvoiceAmountDue: 48_400,
    });
  });

  it("creates the shared tax rate under its fixed idempotency key", async () => {
    const draft = await draftCampaign();
    await prisma.brand.update({
      where: { id: draft.brand.brandId },
      data: { billingAddress: AMSTERDAM },
    });

    await ensureDraftInvoice(await draftInvoiceCampaign(draft.campaignId));

    expect(
      fake.services
        .requests()
        .filter((r) => r.route === STRIPE_ROUTES.createTaxRate)
        .map((r) => r.idempotencyKey),
    ).toEqual(["platform-nl-vat-tax-rate"]);
  });
});

describe("ensureDraftInvoice, called directly", () => {
  it("refuses a brand without a Stripe customer, before any Stripe call", async () => {
    const draft = await draftCampaign();
    await prisma.brand.update({
      where: { id: draft.brand.brandId },
      data: { stripeCustomerId: null },
    });

    expect(
      await ensureDraftInvoice(await draftInvoiceCampaign(draft.campaignId)),
    ).toEqual({
      kind: "failed",
      reason: BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
    });
    expect(fake.services.requests()).toEqual([]);
  });

  it("refuses a total above the invoice limit and leaves the draft as it was", async () => {
    const draft = await draftCampaign();
    const before = await latestInvoice(draft.campaignId);
    await prisma.campaign.update({
      where: { id: draft.campaignId },
      data: { platformFeeAmount: 100_000_000 },
    });

    expect(
      await ensureDraftInvoice(await draftInvoiceCampaign(draft.campaignId)),
    ).toEqual({
      kind: "failed",
      reason: "Invoice total can be at most 999,999.99",
    });
    expect(stripeWrites()).toEqual([]);
    expect(await latestInvoice(draft.campaignId)).toEqual(before);
  });
});
