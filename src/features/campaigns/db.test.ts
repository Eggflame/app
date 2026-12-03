import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import {
  ACTIVATION_CLAIM_TTL_MS,
  claimCampaignActivation,
  createCampaign,
  flipCampaignStatus,
  getAdminCampaignWithRelations,
  getRecentCampaigns,
  isActivationInFlight,
  notArchivedCampaign,
  releaseCampaignActivation,
  setCampaignArchivedAt,
  updateCampaign,
} from "@/features/campaigns/db";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

type TaggedOp = { op: string; args: Record<string, unknown> };

const tag = (op: string) =>
  ((args: Record<string, unknown>) => ({ op, args })) as never;

const batchOps = (): TaggedOp[] =>
  vi.mocked(db.$transaction).mock.calls[0][0] as unknown as TaggedOp[];

function setExistingCampaign(overrides: {
  status?: string;
  lineItemIds?: string[];
}) {
  resolve(db.campaign.findUnique, {
    id: "cmp_1",
    brandId: "brand_1",
    status: overrides.status ?? "draft",
    lineItems: (overrides.lineItemIds ?? []).map((id) => ({ id })),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.brand.findUniqueOrThrow, {
    currency: "GBP",
  });
  resolve(db.campaign.create, { id: "cmp_new" });
  resolve(db.campaign.findUniqueOrThrow, {
    id: "cmp_1",
  });
  resolve(db.campaign.updateMany, { count: 1 });
  vi.mocked(db.campaign.update).mockImplementation(tag("campaign.update"));
  vi.mocked(db.campaignLineItem.create).mockImplementation(
    tag("lineItem.create"),
  );
  vi.mocked(db.campaignLineItem.update).mockImplementation(
    tag("lineItem.update"),
  );
  vi.mocked(db.campaignLineItem.delete).mockImplementation(
    tag("lineItem.delete"),
  );
  resolve(db.$transaction, []);
});

describe("createCampaign", () => {
  it("snapshots the brand's currency onto the campaign", async () => {
    resolve(db.brand.findUniqueOrThrow, {
      currency: "USD",
    });

    await createCampaign("brand_1", { name: "Spring" });

    expect(db.brand.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: "brand_1" },
      select: { currency: true },
    });
    expect(vi.mocked(db.campaign.create).mock.calls[0][0]).toMatchObject({
      data: { currency: "USD", brandId: "brand_1" },
    });
  });

  it("creates as draft when no status is supplied", async () => {
    await createCampaign("brand_1", { name: "Spring" });

    expect(vi.mocked(db.campaign.create).mock.calls[0][0]).toMatchObject({
      data: { status: "draft" },
    });
  });

  it("passes an explicitly supplied status straight through", async () => {
    await createCampaign("brand_1", { name: "Spring", status: "active" });

    expect(vi.mocked(db.campaign.create).mock.calls[0][0]).toMatchObject({
      data: { status: "active" },
    });
  });

  it("converts the platform fee from major units to cents", async () => {
    await createCampaign("brand_1", {
      name: "Spring",
      platformFeeAmount: 12.34,
    });

    expect(vi.mocked(db.campaign.create).mock.calls[0][0]).toMatchObject({
      data: { platformFeeAmount: 1234 },
    });
  });

  it("keeps a zero platform fee (typeof number, not truthiness)", async () => {
    await createCampaign("brand_1", { name: "Spring", platformFeeAmount: 0 });

    expect(vi.mocked(db.campaign.create).mock.calls[0][0]).toMatchObject({
      data: { platformFeeAmount: 0 },
    });
  });

  it("stores the platform fee percentage when one is set", async () => {
    await createCampaign("brand_1", {
      name: "Spring",
      platformFeeAmount: 25,
      platformFeePercent: 25,
    });

    expect(vi.mocked(db.campaign.create).mock.calls[0][0]).toMatchObject({
      data: { platformFeeAmount: 2500, platformFeePercent: 25 },
    });
  });

  it("stores the campaign's payment terms, including zero days", async () => {
    await createCampaign("brand_1", { name: "Spring", paymentTermsDays: 0 });

    expect(vi.mocked(db.campaign.create).mock.calls[0][0]).toMatchObject({
      data: { paymentTermsDays: 0 },
    });
  });

  it("stores targetDate as a UTC midnight Date", async () => {
    await createCampaign("brand_1", {
      name: "Spring",
      targetDate: "2026-10-20",
    });

    expect(vi.mocked(db.campaign.create).mock.calls[0][0]).toMatchObject({
      data: {
        targetDate: new Date("2026-10-20T00:00:00.000Z"),
      },
    });
  });

  it("omits platformFeeAmount entirely when it is not provided", async () => {
    await createCampaign("brand_1", { name: "Spring" });

    const args = vi.mocked(db.campaign.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    };
    expect("platformFeeAmount" in args.data).toBe(false);
  });

  it("creates nested line items with cents amounts and a deliverable each", async () => {
    await createCampaign("brand_1", {
      name: "Spring",
      lineItems: [
        { description: "Reel", amount: 1500.5, creatorId: "cr_1" },
        { amount: 0.01, creatorId: "cr_2" },
      ],
    });

    expect(vi.mocked(db.campaign.create).mock.calls[0][0]).toMatchObject({
      data: {
        lineItems: {
          create: [
            {
              description: "Reel",
              amount: 150_050,
              creatorId: "cr_1",
              deliverable: { create: { description: "" } },
            },
            {
              description: "",
              amount: 1,
              creatorId: "cr_2",
              deliverable: { create: { description: "" } },
            },
          ],
        },
      },
    });
  });

  it.each([[undefined], [[]]])(
    "omits the lineItems key when lineItems is %p",
    async (lineItems) => {
      await createCampaign("brand_1", { name: "Spring", lineItems });

      const args = vi.mocked(db.campaign.create).mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect("lineItems" in args.data).toBe(false);
    },
  );

  it("returns the created campaign with brand and line items included", async () => {
    resolve(db.campaign.create, { id: "cmp_x" });

    const created = await createCampaign("brand_1", { name: "Spring" });

    expect(created).toEqual({ id: "cmp_x" });
    expect(vi.mocked(db.campaign.create).mock.calls[0][0]).toMatchObject({
      include: {
        brand: { include: { organization: true } },
        lineItems: true,
      },
    });
  });
});

describe("updateCampaign", () => {
  it("returns not_found when no campaign matches the id", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await updateCampaign("cmp_1", "brand_1", { name: "New" });

    expect(result).toEqual({ kind: "not_found" });
    expect(db.campaign.findUnique).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
      include: { lineItems: { select: { id: true } } },
    });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ["referenceId", { referenceId: "PO-1" }],
    ["lineItems", { lineItems: [] }],
    ["platformFeeAmount", { platformFeeAmount: 10 }],
  ])(
    "returns locked when a non-draft campaign touches %s",
    async (_field, patch) => {
      setExistingCampaign({ status: "active" });

      const result = await updateCampaign("cmp_1", "brand_1", patch);

      expect(result).toEqual({ kind: "locked" });
      expect(db.$transaction).not.toHaveBeenCalled();
      expect(db.campaign.findUniqueOrThrow).not.toHaveBeenCalled();
    },
  );

  it("treats a null referenceId as touching a locked field", async () => {
    setExistingCampaign({ status: "completed" });

    const result = await updateCampaign("cmp_1", "brand_1", {
      referenceId: null,
    });

    expect(result).toEqual({ kind: "locked" });
  });

  it("allows name, brief and internalNotes on a non-draft campaign", async () => {
    setExistingCampaign({ status: "active" });

    const result = await updateCampaign("cmp_1", "brand_1", {
      name: "Renamed",
      brief: "b",
      internalNotes: null,
    });

    expect(result).toMatchObject({ kind: "updated" });
    expect(batchOps()).toEqual([
      {
        op: "campaign.update",
        args: {
          where: { id: "cmp_1" },
          data: { name: "Renamed", brief: "b", internalNotes: null },
        },
      },
    ]);
  });

  it("converts platformFeeAmount to cents on a draft campaign", async () => {
    setExistingCampaign({ status: "draft" });

    await updateCampaign("cmp_1", "brand_1", { platformFeeAmount: 7.5 });

    expect(batchOps()[0].args).toEqual({
      where: { id: "cmp_1" },
      data: { platformFeeAmount: 750 },
    });
  });

  it("writes the platform fee percentage, including null for fixed mode", async () => {
    setExistingCampaign({ status: "draft" });

    await updateCampaign("cmp_1", "brand_1", { platformFeePercent: null });

    expect(batchOps()[0].args).toEqual({
      where: { id: "cmp_1" },
      data: { platformFeePercent: null },
    });
  });

  it("locks the platform fee percentage outside draft", async () => {
    setExistingCampaign({ status: "active" });

    const result = await updateCampaign("cmp_1", "brand_1", {
      platformFeePercent: 25,
    });

    expect(result).toEqual({ kind: "locked" });
  });

  it("writes the campaign's payment terms on a draft", async () => {
    setExistingCampaign({ status: "draft" });

    await updateCampaign("cmp_1", "brand_1", { paymentTermsDays: 14 });

    expect(batchOps()[0].args).toEqual({
      where: { id: "cmp_1" },
      data: { paymentTermsDays: 14 },
    });
  });

  it("locks the payment terms outside draft", async () => {
    setExistingCampaign({ status: "active" });

    const result = await updateCampaign("cmp_1", "brand_1", {
      paymentTermsDays: 14,
    });

    expect(result).toEqual({ kind: "locked" });
  });

  it("updates rows with an id, creates rows without one, deletes dropped ids", async () => {
    setExistingCampaign({ lineItemIds: ["li_keep", "li_gone", "li_gone_2"] });

    await updateCampaign("cmp_1", "brand_1", {
      lineItems: [
        { id: "li_keep", description: "Kept", amount: 20, creatorId: "cr_1" },
        { description: "Brand new", amount: 5.5, creatorId: "cr_2" },
      ],
    });

    expect(batchOps()).toEqual([
      { op: "lineItem.delete", args: { where: { id: "li_gone" } } },
      { op: "lineItem.delete", args: { where: { id: "li_gone_2" } } },
      {
        op: "lineItem.update",
        args: {
          where: { id: "li_keep", campaignId: "cmp_1" },
          data: { description: "Kept", amount: 2000, creatorId: "cr_1" },
        },
      },
      {
        op: "lineItem.create",
        args: {
          data: {
            campaignId: "cmp_1",
            description: "Brand new",
            amount: 550,
            creatorId: "cr_2",
            deliverable: { create: { description: "" } },
          },
        },
      },
    ]);
  });

  it("deletes every existing line item when an empty snapshot is sent", async () => {
    setExistingCampaign({ lineItemIds: ["li_1", "li_2"] });

    await updateCampaign("cmp_1", "brand_1", { lineItems: [] });

    expect(batchOps().map((o) => o.op)).toEqual([
      "lineItem.delete",
      "lineItem.delete",
    ]);
  });

  it("defaults a missing line-item description to an empty string", async () => {
    setExistingCampaign({ lineItemIds: ["li_1"] });

    await updateCampaign("cmp_1", "brand_1", {
      lineItems: [
        { id: "li_1", amount: 1, creatorId: "cr_1" },
        { amount: 2, creatorId: "cr_2" },
      ],
    });

    const [update, create] = batchOps();
    expect(update.args.data).toMatchObject({ description: "" });
    expect(create.args.data).toMatchObject({
      description: "",
      deliverable: { create: { description: "" } },
    });
  });

  it("rejects an incoming line-item id the campaign does not own before any write", async () => {
    setExistingCampaign({ lineItemIds: ["li_1"] });

    const result = await updateCampaign("cmp_1", "brand_1", {
      name: "Renamed",
      lineItems: [
        { id: "li_1", amount: 1, creatorId: "cr_1" },
        { id: "li_foreign", amount: 1, creatorId: "cr_1" },
      ],
    });

    expect(result).toEqual({ kind: "line_item_not_in_campaign" });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.campaign.update).not.toHaveBeenCalled();
    expect(db.campaignLineItem.update).not.toHaveBeenCalled();
    expect(db.campaignLineItem.delete).not.toHaveBeenCalled();
  });

  it("puts the scalar update ahead of the line-item operations", async () => {
    setExistingCampaign({ lineItemIds: [] });

    await updateCampaign("cmp_1", "brand_1", {
      name: "Renamed",
      lineItems: [{ amount: 1, creatorId: "cr_1" }],
    });

    expect(batchOps().map((o) => o.op)).toEqual([
      "campaign.update",
      "lineItem.create",
    ]);
  });

  it("skips the transaction when the patch produces no operations", async () => {
    setExistingCampaign({});

    const result = await updateCampaign("cmp_1", "brand_1", {});

    expect(db.$transaction).not.toHaveBeenCalled();
    expect(result).toEqual({ kind: "updated", campaign: { id: "cmp_1" } });
  });

  it("re-reads the campaign with its brand organisation after updating", async () => {
    setExistingCampaign({});
    resolve(db.campaign.findUniqueOrThrow, {
      id: "cmp_1",
      brand: { organization: { name: "Acme" } },
    });

    const result = await updateCampaign("cmp_1", "brand_1", { name: "New" });

    expect(db.campaign.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
      include: { brand: { include: { organization: true } } },
    });
    expect(result).toEqual({
      kind: "updated",
      campaign: { id: "cmp_1", brand: { organization: { name: "Acme" } } },
    });
  });

  it("moves a draft campaign to another existing brand, re-snapshotting its currency", async () => {
    setExistingCampaign({ status: "draft" });
    resolve(db.brand.findUnique, { id: "brand_2", currency: "USD" });

    const result = await updateCampaign("cmp_1", "brand_2", {});

    expect(db.brand.findUnique).toHaveBeenCalledWith({
      where: { id: "brand_2" },
      select: { id: true, currency: true },
    });
    expect(batchOps()).toEqual([
      {
        op: "campaign.update",
        args: {
          where: { id: "cmp_1" },
          data: { brandId: "brand_2", currency: "USD" },
        },
      },
    ]);
    expect(result).toMatchObject({ kind: "updated" });
  });

  it("is a no-op when the incoming brandId matches the current one", async () => {
    setExistingCampaign({ status: "draft" });

    const result = await updateCampaign("cmp_1", "brand_1", {});

    expect(db.brand.findUnique).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(result).toEqual({ kind: "updated", campaign: { id: "cmp_1" } });
  });

  it("rejects a brand change on a non-draft campaign", async () => {
    setExistingCampaign({ status: "active" });

    const result = await updateCampaign("cmp_1", "brand_2", {});

    expect(result).toEqual({ kind: "brand_locked" });
    expect(db.brand.findUnique).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("rejects a move to a brand that does not exist", async () => {
    setExistingCampaign({ status: "draft" });
    resolve(db.brand.findUnique, null);

    const result = await updateCampaign("cmp_1", "brand_missing", {});

    expect(result).toEqual({ kind: "brand_not_found" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("leaves currency and line items untouched when only the brand moves", async () => {
    setExistingCampaign({ status: "draft", lineItemIds: ["li_1"] });
    resolve(db.brand.findUnique, { id: "brand_2" });

    await updateCampaign("cmp_1", "brand_2", {});

    expect(batchOps()).toEqual([
      {
        op: "campaign.update",
        args: { where: { id: "cmp_1" }, data: { brandId: "brand_2" } },
      },
    ]);
    expect(db.campaignLineItem.delete).not.toHaveBeenCalled();
    expect(db.campaignLineItem.update).not.toHaveBeenCalled();
    expect(db.campaignLineItem.create).not.toHaveBeenCalled();
  });
});

describe("getAdminCampaignWithRelations", () => {
  it("includes each deliverable's link with its two click counters", async () => {
    resolve(db.campaign.findUnique, null);

    await getAdminCampaignWithRelations("cmp_1");

    expect(db.campaign.findUnique).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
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
  });
});

describe("flipCampaignStatus", () => {
  it("compares and sets on the current status", async () => {
    const count = await flipCampaignStatus("cmp_1", "active", "cancelled");

    expect(db.campaign.updateMany).toHaveBeenCalledWith({
      where: { id: "cmp_1", status: "active" },
      data: { status: "cancelled", cancelledAt: expect.any(Date) },
    });
    expect(count).toBe(1);
  });

  it("returns 0 when the guard matched no rows", async () => {
    resolve(db.campaign.updateMany, { count: 0 });

    expect(await flipCampaignStatus("cmp_1", "draft", "active")).toBe(0);
  });

  it("stamps activatedAt when flipping to active", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-28T10:00:00.000Z"));

    await flipCampaignStatus("cmp_1", "draft", "active");

    expect(db.campaign.updateMany).toHaveBeenCalledWith({
      where: { id: "cmp_1", status: "draft" },
      data: {
        status: "active",
        activatedAt: new Date("2026-07-28T10:00:00Z"),
        activationStartedAt: null,
      },
    });
    vi.useRealTimers();
  });

  it("stamps completedAt when flipping to completed", async () => {
    await flipCampaignStatus("cmp_1", "active", "completed");

    expect(db.campaign.updateMany).toHaveBeenCalledWith({
      where: { id: "cmp_1", status: "active" },
      data: { status: "completed", completedAt: expect.any(Date) },
    });
  });

  it("stamps no timestamp for a draft target", async () => {
    await flipCampaignStatus("cmp_1", "active", "draft");

    expect(db.campaign.updateMany).toHaveBeenCalledWith({
      where: { id: "cmp_1", status: "active" },
      data: { status: "draft" },
    });
  });
});

describe("notArchivedCampaign", () => {
  it("matches a null archivedAt and a missing archivedAt field", () => {
    expect(notArchivedCampaign).toEqual({
      OR: [{ archivedAt: null }, { archivedAt: { isSet: false } }],
    });
  });
});

describe("getRecentCampaigns", () => {
  beforeEach(() => {
    resolve(db.campaign.findMany, []);
  });

  it("leaves archived campaigns out", async () => {
    await getRecentCampaigns(5);

    expect(vi.mocked(db.campaign.findMany).mock.calls[0][0]?.where).toEqual(
      notArchivedCampaign,
    );
  });

  it("combines the status filter with the not-archived fragment", async () => {
    await getRecentCampaigns(5, ["draft", "active"]);

    expect(vi.mocked(db.campaign.findMany).mock.calls[0][0]?.where).toEqual({
      ...notArchivedCampaign,
      status: { in: ["draft", "active"] },
    });
  });
});

describe("setCampaignArchivedAt", () => {
  it("writes the archivedAt timestamp", async () => {
    const archivedAt = new Date("2026-11-05T09:00:00.000Z");
    resolve(db.campaign.update, { id: "cmp_1", archivedAt });

    await setCampaignArchivedAt("cmp_1", archivedAt);

    expect(db.campaign.update).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
      data: { archivedAt },
      select: { id: true, archivedAt: true },
    });
  });
});

describe("isActivationInFlight", () => {
  const now = new Date("2026-12-03T12:00:00.000Z");

  it("is false without a claim", () => {
    expect(isActivationInFlight({ activationStartedAt: null }, now)).toBe(
      false,
    );
    expect(isActivationInFlight({}, now)).toBe(false);
  });

  it("is true for a claim younger than the TTL", () => {
    const claimedAt = new Date(now.getTime() - ACTIVATION_CLAIM_TTL_MS + 1);
    expect(isActivationInFlight({ activationStartedAt: claimedAt }, now)).toBe(
      true,
    );
  });

  it("is false once the claim is as old as the TTL", () => {
    const claimedAt = new Date(now.getTime() - ACTIVATION_CLAIM_TTL_MS);
    expect(isActivationInFlight({ activationStartedAt: claimedAt }, now)).toBe(
      false,
    );
  });
});

describe("claimCampaignActivation", () => {
  it("claims a draft whose claim is unset, null or older than ten minutes", async () => {
    const claimedAt = new Date("2026-12-03T12:00:00.000Z");

    const count = await claimCampaignActivation("cmp_1", claimedAt);

    expect(db.campaign.updateMany).toHaveBeenCalledWith({
      where: {
        id: "cmp_1",
        status: "draft",
        OR: [
          { activationStartedAt: null },
          { activationStartedAt: { isSet: false } },
          { activationStartedAt: { lt: new Date("2026-12-03T11:50:00.000Z") } },
        ],
      },
      data: { activationStartedAt: claimedAt },
    });
    expect(count).toBe(1);
  });

  it("returns 0 when a fresh claim exists", async () => {
    resolve(db.campaign.updateMany, { count: 0 });

    expect(await claimCampaignActivation("cmp_1", new Date())).toBe(0);
  });
});

describe("releaseCampaignActivation", () => {
  it("clears only the claim it holds", async () => {
    const claimedAt = new Date("2026-12-03T12:00:00.000Z");

    await releaseCampaignActivation("cmp_1", claimedAt);

    expect(db.campaign.updateMany).toHaveBeenCalledWith({
      where: { id: "cmp_1", activationStartedAt: claimedAt },
      data: { activationStartedAt: null },
    });
  });
});

describe("updateCampaign while activation runs", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function setClaimedDraft(claimedAt: Date) {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      brandId: "brand_1",
      status: "draft",
      activationStartedAt: claimedAt,
      lineItems: [],
    });
  }

  it("refuses a draft save while a fresh claim exists and writes nothing", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T12:00:00.000Z"));
    setClaimedDraft(new Date("2026-12-03T11:55:00.000Z"));

    const result = await updateCampaign("cmp_1", "brand_1", {
      lineItems: [],
    });

    expect(result).toEqual({ kind: "activating" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("allows a draft save once the claim is stale", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T12:00:00.000Z"));
    setClaimedDraft(new Date("2026-12-03T11:30:00.000Z"));

    const result = await updateCampaign("cmp_1", "brand_1", { name: "New" });

    expect(result).toMatchObject({ kind: "updated" });
  });
});
