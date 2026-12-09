import { describe, expect, it } from "vitest";
import { adminDuplicateCampaignAction } from "@/features/campaigns/actions/admin-duplicate-campaign";
import { BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE } from "@/features/campaigns/stripe-customer-gate";
import { prisma } from "../../helpers/db";
import {
  campaign,
  draftCampaign,
  redirectedCampaignId,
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

describe("duplicating a campaign", () => {
  it("copies the brief, and shortens a long name so the copy suffix fits", async () => {
    const draft = await draftCampaign();
    const longName = "N".repeat(120);
    await prisma.campaign.update({
      where: { id: draft.campaignId },
      data: { name: longName, brief: "Film the unboxing." },
    });

    const copyId = await redirectedCampaignId(
      adminDuplicateCampaignAction({ id: draft.campaignId }),
    );

    expect(await campaign(copyId)).toMatchObject({
      name: `${"N".repeat(113)} (copy)`,
      brief: "Film the unboxing.",
      status: "draft",
    });
  });
});

describe("a duplicate is refused", () => {
  async function expectRefused(sourceId: string, serverError: string) {
    const result = await adminDuplicateCampaignAction({ id: sourceId });

    expect(result).toEqual({ serverError });
    expect(await prisma.campaign.count()).toBe(1);
    expect(stripeWrites()).toEqual([]);
  }

  it("for a campaign that does not exist", async () => {
    expect(
      await adminDuplicateCampaignAction({ id: "6b0000000000000000000000" }),
    ).toEqual({ serverError: "Campaign not found" });
  });

  it("for a brand that lost its Stripe customer", async () => {
    const draft = await draftCampaign();
    await prisma.brand.update({
      where: { id: draft.brand.brandId },
      data: { stripeCustomerId: null },
    });

    await expectRefused(
      draft.campaignId,
      BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
    );
  });

  it("when Dutch VAT would take the copy's total above the invoice limit", async () => {
    const draft = await draftCampaign({ amounts: [900_000] });
    await prisma.brand.update({
      where: { id: draft.brand.brandId },
      data: { billingAddress: AMSTERDAM },
    });

    await expectRefused(
      draft.campaignId,
      "Invoice total can be at most 999,999.99",
    );
  });
});
