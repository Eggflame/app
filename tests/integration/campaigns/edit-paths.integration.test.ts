import { describe, expect, it } from "vitest";
import {
  adminCreateCampaignAction,
  adminDeleteCampaignAction,
  adminTransitionCampaignStatusAction,
  adminUpdateCampaignAction,
} from "@/features/campaigns/actions/admin-campaign";
import type { UpdateCampaignInput } from "@/features/campaigns/schema";
import { BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE } from "@/features/campaigns/stripe-customer-gate";
import { asCents, toMajor } from "@/lib/money";
import { major } from "@/test/helpers";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCreatorWithVerifiedConnect } from "../../helpers/seed";
import { fake } from "../stripe";
import {
  activeCampaign,
  campaign,
  campaignRows,
  draftCampaign,
  redirectedCampaignId,
  stripeInvoices,
  stripeWrites,
} from "./scenario";

const UNKNOWN_ID = "6b0000000000000000000000";
const AMSTERDAM = {
  line1: "Damrak 1",
  line2: null,
  city: "Amsterdam",
  state: null,
  postalCode: "1012 LG",
  country: "NL",
};

type Draft = Awaited<ReturnType<typeof draftCampaign>>;

/** The whole edit form as the page submits it, unchanged. */
async function unchangedForm(draft: Draft): Promise<UpdateCampaignInput> {
  const rows = await campaignRows(draft.campaignId);
  return {
    name: rows.name,
    brief: rows.brief,
    referenceId: rows.referenceId ?? "",
    platformFeeAmount: toMajor(asCents(rows.platformFeeAmount)),
    paymentTermsDays: rows.paymentTermsDays,
    lineItems: rows.lineItems.map((item) => ({
      id: item.id,
      description: item.description,
      amount: toMajor(asCents(item.amount)),
      creatorId: item.creatorId,
    })),
  };
}

function save(draft: Draft, data: UpdateCampaignInput) {
  return adminUpdateCampaignAction({
    id: draft.campaignId,
    brandId: draft.brand.brandId,
    data,
  });
}

describe("which draft edits go through the Stripe draft sync", () => {
  async function draftWithoutCustomer() {
    const draft = await draftCampaign({ amounts: [300, 200] });
    await prisma.brand.update({
      where: { id: draft.brand.brandId },
      data: { stripeCustomerId: null },
    });
    return draft;
  }

  const synced: [string, (form: UpdateCampaignInput) => UpdateCampaignInput][] =
    [
      ["a new name", (form) => ({ ...form, name: "Summer launch" })],
      ["a new reference", (form) => ({ ...form, referenceId: "PO-77" })],
      [
        "a new platform fee",
        (form) => ({ ...form, platformFeeAmount: major(25) }),
      ],
      ["new payment terms", (form) => ({ ...form, paymentTermsDays: 45 })],
      [
        "a new line amount",
        (form) => ({
          ...form,
          lineItems: form.lineItems?.map((item, index) =>
            index === 0 ? { ...item, amount: major(350) } : item,
          ),
        }),
      ],
      [
        "one line fewer",
        (form) => ({ ...form, lineItems: form.lineItems?.slice(0, 1) }),
      ],
    ];

  it.each(synced)(
    "%s is synced, so a brand without a Stripe customer refuses it",
    async (_change, edit) => {
      const draft = await draftWithoutCustomer();
      const before = await campaignRows(draft.campaignId);

      const result = await save(draft, edit(await unchangedForm(draft)));

      expect(result).toEqual({
        serverError: BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
      });
      expect(await campaignRows(draft.campaignId)).toEqual(before);
    },
  );

  const unsynced: [
    string,
    (form: UpdateCampaignInput) => UpdateCampaignInput,
  ][] = [
    ["the unchanged form", (form) => form],
    [
      "an empty reference over a missing one",
      (form) => ({ ...form, referenceId: "" }),
    ],
    [
      "the same line items in another order",
      (form) => ({ ...form, lineItems: form.lineItems?.toReversed() }),
    ],
    ["a brief", (form) => ({ ...form, brief: "Film the unboxing." })],
  ];

  it.each(unsynced)(
    "%s is not synced, and saves without calling Stripe",
    async (_change, edit) => {
      const draft = await draftWithoutCustomer();

      const form = edit(await unchangedForm(draft));

      const result = await save(draft, form);

      expect(result?.serverError).toBeUndefined();
      expect(fake.services.requests()).toEqual([]);
      expect(await campaignRows(draft.campaignId)).toMatchObject({
        brief: form.brief,
        referenceId: form.referenceId,
      });
    },
  );
});

describe("editing a draft", () => {
  it("recomputes a percent fee from the new line items", async () => {
    const customerId = await fake.client.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(fake.client);
    const campaignId = await redirectedCampaignId(
      adminCreateCampaignAction({
        brandId: brand.brandId,
        name: "Percent fee",
        platformFeePercent: 10,
        lineItems: [{ amount: major(300), creatorId: creator.creatorId }],
      }),
    );
    const [lineItem] = (await campaignRows(campaignId)).lineItems;

    const result = await adminUpdateCampaignAction({
      id: campaignId,
      brandId: brand.brandId,
      data: {
        lineItems: [
          { id: lineItem.id, amount: major(500), creatorId: creator.creatorId },
        ],
      },
    });

    expect(result?.serverError).toBeUndefined();
    expect(await campaign(campaignId)).toMatchObject({
      platformFeePercent: 10,
      platformFeeAmount: 5_000,
    });
    expect(stripeInvoices(customerId)).toEqual([
      expect.objectContaining({ status: "draft" }),
    ]);
  });

  it("refuses a line item for a creator that does not exist", async () => {
    const draft = await draftCampaign();

    const result = await save(draft, {
      lineItems: [{ amount: major(100), creatorId: UNKNOWN_ID }],
    });

    expect(result).toEqual({
      serverError: `Creator ${UNKNOWN_ID} not found`,
    });
    expect(stripeWrites()).toEqual([]);
  });

  it("refuses a total that Dutch VAT takes above the invoice limit", async () => {
    const draft = await draftCampaign({
      brand: { billingAddress: AMSTERDAM },
    });
    const before = await campaignRows(draft.campaignId);
    fake.services.clearTraffic();

    const result = await save(draft, { platformFeeAmount: major(900_000) });

    expect(result).toEqual({
      serverError: "Invoice total can be at most 999,999.99",
    });
    expect(stripeWrites()).toEqual([]);
    expect(await campaignRows(draft.campaignId)).toEqual(before);
  });

  it("refuses a move to a brand that does not exist, before any Stripe call", async () => {
    const draft = await draftCampaign();

    const result = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: UNKNOWN_ID,
      data: { name: "Moved" },
    });

    expect(result).toEqual({ serverError: "Brand not found" });
    expect(fake.services.requests()).toEqual([]);
    expect((await campaign(draft.campaignId)).brandId).toBe(
      draft.brand.brandId,
    );
  });
});

describe("creating a campaign is refused", () => {
  it("for a brand that does not exist", async () => {
    const creator = await seedCreatorWithVerifiedConnect(fake.client);

    const result = await adminCreateCampaignAction({
      brandId: UNKNOWN_ID,
      name: "Nowhere",
      lineItems: [{ amount: major(100), creatorId: creator.creatorId }],
    });

    expect(result).toEqual({
      serverError: BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
    });
    expect(await prisma.campaign.count()).toBe(0);
  });

  it("when Dutch VAT takes the total above the invoice limit", async () => {
    const customerId = await fake.client.seedCustomer();
    const brand = await seedBrand({
      stripeCustomerId: customerId,
      billingAddress: AMSTERDAM,
    });
    const creator = await seedCreatorWithVerifiedConnect(fake.client);

    const result = await adminCreateCampaignAction({
      brandId: brand.brandId,
      name: "Too big",
      lineItems: [{ amount: major(900_000), creatorId: creator.creatorId }],
    });

    expect(result).toEqual({
      serverError: "Invoice total can be at most 999,999.99",
    });
    expect(await prisma.campaign.count()).toBe(0);
    expect(stripeInvoices(customerId)).toEqual([]);
  });
});

describe("deleting a campaign is refused", () => {
  it("for a campaign that does not exist", async () => {
    const draft = await draftCampaign();

    expect(
      await adminDeleteCampaignAction({
        id: UNKNOWN_ID,
        brandId: draft.brand.brandId,
      }),
    ).toEqual({ serverError: "Campaign not found" });
  });

  it("for a draft that holds two payouts, and names the count", async () => {
    const active = await activeCampaign({ amounts: [300, 200] });
    await prisma.campaign.update({
      where: { id: active.campaignId },
      data: { status: "draft" },
    });

    expect(
      await adminDeleteCampaignAction({
        id: active.campaignId,
        brandId: active.brand.brandId,
      }),
    ).toEqual({
      serverError: "This campaign has 2 payouts and cannot be deleted.",
    });
    expect(stripeWrites()).toEqual([]);
  });
});

describe("a status transition", () => {
  it("refuses a manual completion", async () => {
    const active = await activeCampaign();

    expect(
      await adminTransitionCampaignStatusAction({
        campaignId: active.campaignId,
        newStatus: "completed",
      }),
    ).toEqual({
      serverError: 'Cannot transition campaign from "active" to "completed"',
    });
    expect((await campaign(active.campaignId)).status).toBe("active");
  });
});
