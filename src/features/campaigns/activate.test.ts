import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import {
  type CampaignWithRelations,
  checkPreconditions,
} from "@/features/campaigns/activate";

function buildBrand(overrides: Record<string, unknown> = {}) {
  return {
    id: "br_1",
    stripeCustomerId: "cus_1",
    paymentTerms: 30,
    billingAddress: null,
    organization: { name: "Acme" },
    ...overrides,
  };
}

function buildLineItem(amount = 50_000, id = "li_x") {
  return {
    id,
    amount,
    creatorId: "cr_1",
    creator: {
      id: "cr_1",
      stripeAccountId: "acct_1",
      organization: { name: "Cool Creator" },
    },
  };
}

function buildCampaign(
  overrides: Record<string, unknown> = {},
): CampaignWithRelations {
  return {
    id: "cmp_1",
    brandId: "br_1",
    name: "Spring Drop",
    referenceId: "REF-1",
    currency: "EUR",
    status: "draft",
    platformFeeAmount: 0,
    brand: buildBrand(),
    lineItems: [buildLineItem(50_000, "li_1")],
    ...overrides,
  } as unknown as CampaignWithRelations;
}

describe("checkPreconditions", () => {
  it("passes with one line item, a Stripe customer, and a positive total", () => {
    expect(checkPreconditions(buildCampaign())).toEqual({
      kind: "continue",
      totalAmountCents: 50_000,
      stripeCustomerId: "cus_1",
    });
  });

  it("rejects zero line items even with a positive platform fee", () => {
    expect(
      checkPreconditions(
        buildCampaign({ lineItems: [], platformFeeAmount: 5_000 }),
      ),
    ).toEqual({
      kind: "failed",
      reason: "Add at least one creator line item to activate",
    });
  });

  it("requires the brand to have a Stripe customer", () => {
    expect(
      checkPreconditions(
        buildCampaign({
          brand: buildBrand({ stripeCustomerId: null }),
        }),
      ),
    ).toEqual({
      kind: "failed",
      reason: "Brand does not have a Stripe customer set up",
    });
  });

  it("treats an empty-string Stripe customer id as missing", () => {
    expect(
      checkPreconditions(
        buildCampaign({ brand: buildBrand({ stripeCustomerId: "" }) }),
      ),
    ).toMatchObject({
      kind: "failed",
      reason: "Brand does not have a Stripe customer set up",
    });
  });

  it("sums every line item and adds the platform fee", () => {
    expect(
      checkPreconditions(
        buildCampaign({
          lineItems: [
            buildLineItem(50_000, "li_1"),
            buildLineItem(25_000, "li_2"),
          ],
          platformFeeAmount: 7_500,
        }),
      ),
    ).toEqual({
      kind: "continue",
      totalAmountCents: 82_500,
      stripeCustomerId: "cus_1",
    });
  });

  it("counts the platform fee towards the positive-total check", () => {
    expect(
      checkPreconditions(
        buildCampaign({
          lineItems: [buildLineItem(0)],
          platformFeeAmount: 1_000,
        }),
      ),
    ).toEqual({
      kind: "continue",
      totalAmountCents: 1_000,
      stripeCustomerId: "cus_1",
    });
  });

  it("rejects a zero total", () => {
    expect(
      checkPreconditions(
        buildCampaign({ lineItems: [buildLineItem(0)], platformFeeAmount: 0 }),
      ),
    ).toEqual({
      kind: "failed",
      reason: "Total amount must be greater than 0",
    });
  });

  it("rejects an entirely empty campaign for its missing line item first", () => {
    expect(
      checkPreconditions(
        buildCampaign({ lineItems: [], platformFeeAmount: 0 }),
      ),
    ).toEqual({
      kind: "failed",
      reason: "Add at least one creator line item to activate",
    });
  });

  it("rejects a negative total even with a positive fee", () => {
    expect(
      checkPreconditions(
        buildCampaign({
          lineItems: [buildLineItem(-5_000)],
          platformFeeAmount: 1_000,
        }),
      ),
    ).toEqual({
      kind: "failed",
      reason: "Total amount must be greater than 0",
    });
  });
});
