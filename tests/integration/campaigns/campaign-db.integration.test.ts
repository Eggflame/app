import { describe, expect, it } from "vitest";
import {
  adminCreateCampaignAction,
  adminUpdateCampaignAction,
} from "@/features/campaigns/actions/admin-campaign";
import {
  ACTIVATION_CLAIM_TTL_MS,
  getRecentCampaigns,
  isActivationInFlight,
} from "@/features/campaigns/db";
import { LOCKED_CAMPAIGN_MESSAGE } from "@/features/campaigns/lock";
import type { UpdateCampaignInput } from "@/features/campaigns/schema";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCampaign, seedCreator } from "../../helpers/seed";
import { fake } from "../stripe";
import {
  activate,
  activeCampaign,
  campaign,
  campaignRows,
  cancel,
  draftCampaign,
  redirectedCampaignId,
} from "./scenario";

const ACTIVE_LOCK_MESSAGE =
  "Campaign is locked. Void the invoice to edit line items, fees, or reference ID.";

describe("creating a campaign stores", () => {
  it("the payment terms, the target date at UTC midnight, and a fee-only campaign with no line items", async () => {
    const customerId = await fake.client.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });

    const campaignId = await redirectedCampaignId(
      adminCreateCampaignAction({
        brandId: brand.brandId,
        name: "Fee only",
        platformFeeAmount: 100,
        paymentTermsDays: 0,
        targetDate: "2027-03-01",
      }),
    );

    expect(await campaignRows(campaignId)).toMatchObject({
      status: "draft",
      paymentTermsDays: 0,
      targetDate: new Date("2027-03-01T00:00:00.000Z"),
      platformFeeAmount: 10_000,
      lineItems: [],
    });
  });

  it("an empty description on a line item and its deliverable when none is given", async () => {
    const draft = await draftCampaign();

    const campaignId = await redirectedCampaignId(
      adminCreateCampaignAction({
        brandId: draft.brand.brandId,
        name: "No descriptions",
        lineItems: [{ amount: 100, creatorId: draft.creator.creatorId }],
      }),
    );

    expect((await campaignRows(campaignId)).lineItems).toEqual([
      expect.objectContaining({
        description: "",
        deliverable: expect.objectContaining({ description: "" }),
      }),
    ]);
  });
});

describe("editing a draft writes", () => {
  it("every scalar field it is given", async () => {
    const draft = await draftCampaign();

    const result = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
      data: {
        brief: "Film the unboxing.",
        internalNotes: "Call first.",
        referenceId: "PO-9",
        platformFeeAmount: 12.5,
        platformFeePercent: null,
        paymentTermsDays: 45,
        targetDate: "2027-04-02",
      },
    });

    expect(result?.serverError).toBeUndefined();
    expect(await campaign(draft.campaignId)).toMatchObject({
      brief: "Film the unboxing.",
      internalNotes: "Call first.",
      referenceId: "PO-9",
      platformFeeAmount: 1_250,
      platformFeePercent: null,
      paymentTermsDays: 45,
      targetDate: new Date("2027-04-02T00:00:00.000Z"),
    });
  });

  it("the line item snapshot: drops the missing, updates the kept, adds the new with a deliverable", async () => {
    const draft = await draftCampaign({ amounts: [300, 200] });
    const [kept, dropped] = (await campaignRows(draft.campaignId)).lineItems;
    await prisma.campaignLineItem.update({
      where: { id: kept.id },
      data: { description: "Old" },
    });
    const creatorId = draft.creator.creatorId;

    const result = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
      data: {
        lineItems: [
          { id: kept.id, amount: 350, creatorId },
          { amount: 50, creatorId },
        ],
      },
    });

    expect(result?.serverError).toBeUndefined();
    const { lineItems } = await campaignRows(draft.campaignId);
    expect(lineItems.map((item) => item.id)).not.toContain(dropped.id);
    expect(lineItems).toEqual([
      expect.objectContaining({ id: kept.id, amount: 35_000, description: "" }),
      expect.objectContaining({
        amount: 5_000,
        description: "",
        deliverable: expect.objectContaining({
          description: "",
          status: "pending",
        }),
      }),
    ]);
  });

  it("nothing for a mix of its own line item and one of another campaign", async () => {
    const draft = await draftCampaign();
    const other = await draftCampaign();
    const [own] = (await campaignRows(draft.campaignId)).lineItems;
    const [foreign] = (await campaignRows(other.campaignId)).lineItems;
    const before = await campaignRows(draft.campaignId);

    const result = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
      data: {
        lineItems: [
          { id: own.id, amount: 500, creatorId: draft.creator.creatorId },
          { id: foreign.id, amount: 500, creatorId: draft.creator.creatorId },
        ],
      },
    });

    expect(result).toEqual({
      serverError: "A line item does not belong to this campaign.",
    });
    expect((await campaignRows(draft.campaignId)).lineItems).toEqual(
      before.lineItems,
    );
  });

  it("the new brand's currency when the draft moves brand", async () => {
    const draft = await draftCampaign();
    const usd = await seedBrand({
      stripeCustomerId: await fake.client.seedCustomer(),
      currency: "USD",
    });

    const result = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: usd.brandId,
      data: {},
    });

    expect(result?.serverError).toBeUndefined();
    expect(await campaign(draft.campaignId)).toMatchObject({
      brandId: usd.brandId,
      currency: "USD",
    });
  });
});

describe("editing an active campaign", () => {
  it.each<[string, UpdateCampaignInput]>([
    ["reference", { referenceId: "PO-1" }],
    ["line items", { lineItems: [] }],
    ["platform fee", { platformFeeAmount: 1 }],
    ["fee percent", { platformFeePercent: null }],
    ["payment terms", { paymentTermsDays: 7 }],
  ])("refuses the %s", async (_field, data) => {
    const active = await activeCampaign();
    const before = await campaignRows(active.campaignId);

    const result = await adminUpdateCampaignAction({
      id: active.campaignId,
      brandId: active.brand.brandId,
      data,
    });

    expect(result).toEqual({ serverError: ACTIVE_LOCK_MESSAGE });
    expect(await campaignRows(active.campaignId)).toEqual(before);
  });

  it("saves the brief and internal notes", async () => {
    const active = await activeCampaign();

    const result = await adminUpdateCampaignAction({
      id: active.campaignId,
      brandId: active.brand.brandId,
      data: { brief: "New brief", internalNotes: "New notes" },
    });

    expect(result?.serverError).toBeUndefined();
    expect(await campaign(active.campaignId)).toMatchObject({
      brief: "New brief",
      internalNotes: "New notes",
    });
  });
});

describe("editing a cancelled campaign", () => {
  async function cancelledCampaign() {
    const active = await activeCampaign();
    await prisma.campaign.update({
      where: { id: active.campaignId },
      data: {
        brief: "Brief",
        targetDate: new Date("2027-05-01T00:00:00.000Z"),
      },
    });
    expect((await cancel(active.campaignId))?.serverError).toBeUndefined();
    return active;
  }

  async function unchangedLockedForm(
    campaignId: string,
  ): Promise<UpdateCampaignInput> {
    const row = await campaign(campaignId);
    return {
      name: row.name,
      brief: row.brief,
      internalNotes: "Refund agreed by phone.",
      targetDate: "2027-05-01",
    };
  }

  it.each<[string, (form: UpdateCampaignInput) => UpdateCampaignInput]>([
    ["the whole form with only new notes", (form) => form],
    [
      "a brief that differs only in whitespace",
      (form) => ({ ...form, brief: "  Brief \n" }),
    ],
    ["notes alone", (form) => ({ internalNotes: form.internalNotes })],
  ])("saves %s", async (_change, edit) => {
    const cancelled = await cancelledCampaign();

    const result = await adminUpdateCampaignAction({
      id: cancelled.campaignId,
      brandId: cancelled.brand.brandId,
      data: edit(await unchangedLockedForm(cancelled.campaignId)),
    });

    expect(result?.serverError).toBeUndefined();
    expect((await campaign(cancelled.campaignId)).internalNotes).toBe(
      "Refund agreed by phone.",
    );
  });

  it.each<[string, (form: UpdateCampaignInput) => UpdateCampaignInput]>([
    ["a new name", (form) => ({ ...form, name: "Renamed" })],
    ["a new brief", (form) => ({ ...form, brief: "Other brief" })],
    ["a new target date", (form) => ({ ...form, targetDate: "2027-06-01" })],
    ["a cleared target date", (form) => ({ ...form, targetDate: null })],
    ["a reference", (form) => ({ ...form, referenceId: "" })],
    ["line items", (form) => ({ ...form, lineItems: [] })],
    ["a platform fee", (form) => ({ ...form, platformFeeAmount: 0 })],
    ["a fee percent", (form) => ({ ...form, platformFeePercent: null })],
    ["payment terms", (form) => ({ ...form, paymentTermsDays: null })],
  ])("refuses %s", async (_change, edit) => {
    const cancelled = await cancelledCampaign();
    const before = await campaignRows(cancelled.campaignId);

    const result = await adminUpdateCampaignAction({
      id: cancelled.campaignId,
      brandId: cancelled.brand.brandId,
      data: edit(await unchangedLockedForm(cancelled.campaignId)),
    });

    expect(result).toEqual({ serverError: LOCKED_CAMPAIGN_MESSAGE });
    expect(await campaignRows(cancelled.campaignId)).toEqual(before);
  });

  it("refuses a move to another brand", async () => {
    const cancelled = await cancelledCampaign();
    const other = await seedBrand({
      stripeCustomerId: await fake.client.seedCustomer(),
    });

    const result = await adminUpdateCampaignAction({
      id: cancelled.campaignId,
      brandId: other.brandId,
      data: {},
    });

    expect(result).toEqual({ serverError: LOCKED_CAMPAIGN_MESSAGE });
    expect((await campaign(cancelled.campaignId)).brandId).toBe(
      cancelled.brand.brandId,
    );
  });

  it("saves a missing target date as missing", async () => {
    const cancelled = await cancelledCampaign();
    await prisma.campaign.update({
      where: { id: cancelled.campaignId },
      data: { targetDate: null },
    });

    const result = await adminUpdateCampaignAction({
      id: cancelled.campaignId,
      brandId: cancelled.brand.brandId,
      data: { targetDate: null, internalNotes: "Noted." },
    });

    expect(result?.serverError).toBeUndefined();
  });
});

describe("the activation claim", () => {
  it("expires exactly at the time limit", () => {
    const startedAt = new Date("2027-01-01T00:00:00.000Z");
    const at = (ms: number) => new Date(startedAt.getTime() + ms);

    expect(
      isActivationInFlight(
        { activationStartedAt: startedAt },
        at(ACTIVATION_CLAIM_TTL_MS - 1),
      ),
    ).toBe(true);
    expect(
      isActivationInFlight(
        { activationStartedAt: startedAt },
        at(ACTIVATION_CLAIM_TTL_MS),
      ),
    ).toBe(false);
    expect(isActivationInFlight({ activationStartedAt: null })).toBe(false);
  });

  it("a failed activation releases only its own claim", async () => {
    const failing = await draftCampaign();
    await fake.client.setAccountVerified(
      failing.creator.stripeAccountId,
      false,
    );
    const running = await draftCampaign();
    const otherClaim = new Date();
    await prisma.campaign.update({
      where: { id: running.campaignId },
      data: { activationStartedAt: otherClaim },
    });

    expect((await activate(failing.campaignId))?.serverError).toBeDefined();

    expect((await campaign(failing.campaignId)).activationStartedAt).toBeNull();
    expect((await campaign(running.campaignId)).activationStartedAt).toEqual(
      otherClaim,
    );
  });
});

describe("the recent campaigns", () => {
  async function seeded(count: number) {
    const brand = await seedBrand();
    const { creatorId } = await seedCreator();
    const ids: string[] = [];
    for (let index = 0; index < count; index++) {
      const { campaignId } = await seedCampaign(brand.brandId, [{ creatorId }]);
      await prisma.campaign.update({
        where: { id: campaignId },
        data: { createdAt: new Date(Date.UTC(2027, 0, index + 1)) },
      });
      ids.push(campaignId);
    }
    return ids;
  }

  it("lists the newest five by default, without the archived", async () => {
    const ids = await seeded(7);
    await prisma.campaign.update({
      where: { id: ids[6] },
      data: { status: "active", archivedAt: new Date() },
    });

    const recent = await getRecentCampaigns();

    expect(recent.map((row) => row.id)).toEqual([
      ids[5],
      ids[4],
      ids[3],
      ids[2],
      ids[1],
    ]);
  });

  it("keeps only the given statuses, and every status for an empty list", async () => {
    const ids = await seeded(3);
    await prisma.campaign.update({
      where: { id: ids[1] },
      data: { status: "active" },
    });

    expect(
      (await getRecentCampaigns(5, ["active"])).map((row) => row.id),
    ).toEqual([ids[1]]);
    expect((await getRecentCampaigns(5, [])).map((row) => row.id)).toEqual([
      ids[2],
      ids[1],
      ids[0],
    ]);
  });
});
