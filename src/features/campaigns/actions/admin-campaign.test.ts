import { addDays } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

vi.mock("@/features/campaigns/activate", () => ({
  activateCampaign: vi.fn(),
}));

vi.mock("@/features/campaigns/cancel", () => ({
  cancelCampaign: vi.fn(),
}));

vi.mock("@/features/campaigns/status", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/campaigns/status")>();
  return { ...actual, canTransition: vi.fn(actual.canTransition) };
});

vi.mock("@/lib/logger");

import {
  adminCreateCampaignAction,
  adminDeleteCampaignAction,
  adminTransitionCampaignStatusAction,
  adminUpdateCampaignAction,
} from "@/features/campaigns/actions/admin-campaign";
import { activateCampaign } from "@/features/campaigns/activate";
import { cancelCampaign } from "@/features/campaigns/cancel";
import { canTransition } from "@/features/campaigns/status";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const NOW = new Date("2026-07-28T09:00:00.000Z");

function createdCampaign(overrides: Record<string, unknown> = {}) {
  return {
    id: "cmp_1",
    name: "Spring Drop",
    status: "draft",
    brandId: "brd_1",
    currency: "EUR",
    lineItems: [],
    ...overrides,
  };
}

describe("adminCreateCampaignAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    resolve(db.brand.findUniqueOrThrow, {
      currency: "EUR",
    });
    resolve(db.campaign.create, createdCampaign());
    resolve(db.brand.findUnique, {
      paymentTerms: 45,
    });
    resolve(activateCampaign, {
      kind: "activated",
      campaign: createdCampaign({ status: "active" }),
      invoice: { id: "inv_1" },
    });
    resolve(db.campaign.delete, {});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates a plain draft without touching activation", async () => {
    const result = await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "draft",
    });

    expect(result).toMatchObject({ data: { campaign: { id: "cmp_1" } } });
    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Spring Drop",
          status: "draft",
          brandId: "brd_1",
          currency: "EUR",
        }),
      }),
    );
    expect(activateCampaign).not.toHaveBeenCalled();
    expect(db.brand.findUnique).not.toHaveBeenCalled();
  });

  it("omits status entirely and still creates a draft", async () => {
    await adminCreateCampaignAction({ brandId: "brd_1", name: "Spring Drop" });

    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "draft" }),
      }),
    );
    expect(activateCampaign).not.toHaveBeenCalled();
  });

  it("creates as draft first even when the requested status is active", async () => {
    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "draft" }),
      }),
    );
    const createOrder = vi.mocked(db.campaign.create).mock
      .invocationCallOrder[0];
    const activateOrder =
      vi.mocked(activateCampaign).mock.invocationCallOrder[0];
    expect(createOrder).toBeLessThan(activateOrder);
  });

  it("derives dueDate from the brand's payment terms", async () => {
    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      dueDate: addDays(NOW, 45),
    });
  });

  it("falls back to 30-day terms when the brand row is missing", async () => {
    resolve(db.brand.findUnique, null);

    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      dueDate: addDays(NOW, 30),
    });
  });

  it("falls back to 30-day terms when paymentTerms is null", async () => {
    resolve(db.brand.findUnique, {
      paymentTerms: null,
    });

    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      dueDate: addDays(NOW, 30),
    });
  });

  it("returns the activated campaign, not the draft row", async () => {
    const result = await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(result).toMatchObject({
      data: { campaign: { id: "cmp_1", status: "active" } },
    });
  });

  it("deletes the freshly created campaign when activation fails", async () => {
    resolve(activateCampaign, {
      kind: "failed",
      reason: "Creator is not verified",
    });

    const result = await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(result).toEqual({ serverError: "Creator is not verified" });
    expect(db.campaign.delete).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
    });
  });

  it("converts line items and the platform fee to cents on create", async () => {
    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      platformFeeAmount: 12.5,
      lineItems: [{ amount: 100, creatorId: "crt_1", description: "Reel" }],
    });

    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platformFeeAmount: 1250,
          lineItems: {
            create: [
              {
                description: "Reel",
                amount: 10_000,
                creatorId: "crt_1",
                deliverable: { create: { description: "" } },
              },
            ],
          },
        }),
      }),
    );
  });

  it("rejects a blank name before any database call", async () => {
    const result = await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.campaign.create).not.toHaveBeenCalled();
  });
});

describe("adminUpdateCampaignAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.$transaction, []);
    resolve(
      db.campaign.findUniqueOrThrow,
      createdCampaign({ name: "Renamed" }),
    );
  });

  it("maps not_found to a Campaign not found error", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { name: "Renamed" },
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("maps locked to the void-the-invoice error", async () => {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      brandId: "brd_1",
      status: "active",
      lineItems: [],
    });

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { referenceId: "PO-9" },
    });

    expect(result).toEqual({
      serverError:
        "Campaign is locked. Void the invoice to edit line items, fees, or reference ID.",
    });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("returns the updated campaign on the updated branch", async () => {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      brandId: "brd_1",
      status: "draft",
      lineItems: [],
    });

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { name: "Renamed" },
    });

    expect(result).toEqual({ data: createdCampaign({ name: "Renamed" }) });
    expect(db.campaign.update).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
      data: { name: "Renamed" },
    });
  });

  it("allows editing name on a locked campaign because it is not a locked field", async () => {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      brandId: "brd_1",
      status: "active",
      lineItems: [],
    });

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { name: "Renamed" },
    });

    expect(result).toHaveProperty("data");
  });

  it("moves a draft campaign to another brand", async () => {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      brandId: "brd_1",
      status: "draft",
      lineItems: [],
    });
    resolve(db.brand.findUnique, { id: "brd_2" });

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_2",
      data: {},
    });

    expect(result).toHaveProperty("data");
    expect(db.campaign.update).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
      data: { brandId: "brd_2" },
    });
  });

  it("maps brand_locked to a draft-only error on a non-draft campaign", async () => {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      brandId: "brd_1",
      status: "active",
      lineItems: [],
    });

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_2",
      data: {},
    });

    expect(result).toEqual({
      serverError: "Brand can only be changed while the campaign is a draft.",
    });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("maps brand_not_found to a Brand not found error", async () => {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      brandId: "brd_1",
      status: "draft",
      lineItems: [],
    });
    resolve(db.brand.findUnique, null);

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_missing",
      data: {},
    });

    expect(result).toEqual({ serverError: "Brand not found" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe("adminDeleteCampaignAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.campaign.delete, {});
  });

  it("rejects a missing campaign", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await adminDeleteCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.campaign.delete).not.toHaveBeenCalled();
  });

  it("rejects a campaign owned by another brand", async () => {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      brandId: "brd_other",
      status: "draft",
    });

    const result = await adminDeleteCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.campaign.delete).not.toHaveBeenCalled();
  });

  it.each([
    "active",
    "completed",
    "cancelled",
  ])("refuses to delete a %s campaign", async (status) => {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      brandId: "brd_1",
      status,
    });

    const result = await adminDeleteCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
    });

    expect(result).toEqual({
      serverError:
        "Only draft campaigns can be deleted. Active or completed campaigns cannot be removed.",
    });
    expect(db.campaign.delete).not.toHaveBeenCalled();
  });

  it("deletes a draft campaign and returns the deleted row", async () => {
    const existing = { id: "cmp_1", brandId: "brd_1", status: "draft" };
    resolve(db.campaign.findUnique, existing);
    resolve(db.campaign.findFirst, existing);

    const result = await adminDeleteCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
    });

    expect(result).toEqual({ data: existing });
    expect(db.campaign.delete).toHaveBeenCalledWith({ where: { id: "cmp_1" } });
  });

  it("errors when the scoped delete finds nothing (race)", async () => {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      brandId: "brd_1",
      status: "draft",
    });
    resolve(db.campaign.findFirst, null);

    const result = await adminDeleteCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.campaign.delete).not.toHaveBeenCalled();
  });
});

describe("adminTransitionCampaignStatusAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    resolve(activateCampaign, {
      kind: "activated",
      campaign: createdCampaign({ status: "active" }),
      invoice: { id: "inv_1" },
    });
    resolve(cancelCampaign, { kind: "cancelled" });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setCampaign(
    status: string,
    brand: Record<string, unknown> = {
      paymentTerms: 45,
    },
  ) {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      status,
      brand,
    });
  }

  it("rejects a missing campaign", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "active",
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(activateCampaign).not.toHaveBeenCalled();
  });

  it.each([
    ["draft", "cancelled"],
    ["draft", "completed"],
    ["active", "active"],
    ["active", "completed"],
    ["completed", "cancelled"],
    ["cancelled", "active"],
  ])("refuses the illegal %s -> %s transition", async (from, to) => {
    setCampaign(from);

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: to as "active" | "cancelled" | "completed" | "draft",
    });

    expect(result).toEqual({
      serverError: `Cannot transition campaign from "${from}" to "${to}"`,
    });
    expect(activateCampaign).not.toHaveBeenCalled();
    expect(cancelCampaign).not.toHaveBeenCalled();
  });

  it("routes active to activateCampaign with a brand-derived dueDate", async () => {
    setCampaign("draft");

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      dueDate: addDays(NOW, 45),
    });
    expect(result).toMatchObject({ data: { status: "active" } });
    expect(cancelCampaign).not.toHaveBeenCalled();
  });

  it("defaults to 30-day terms when the brand has no paymentTerms", async () => {
    setCampaign("draft", { paymentTerms: null });

    await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      dueDate: addDays(NOW, 30),
    });
  });

  it("surfaces an activation failure without deleting the campaign", async () => {
    setCampaign("draft");
    resolve(activateCampaign, {
      kind: "failed",
      reason: "Brand has no Stripe customer",
    });

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "active",
    });

    expect(result).toEqual({ serverError: "Brand has no Stripe customer" });
    expect(db.campaign.delete).not.toHaveBeenCalled();
  });

  it("routes cancelled to cancelCampaign and re-reads the campaign", async () => {
    setCampaign("active");

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "cancelled",
    });

    expect(cancelCampaign).toHaveBeenCalledWith("cmp_1");
    expect(activateCampaign).not.toHaveBeenCalled();
    expect(db.campaign.findUnique).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ data: { id: "cmp_1" } });
  });

  it("surfaces a cancellation failure", async () => {
    setCampaign("active");
    resolve(cancelCampaign, {
      kind: "failed",
      reason: "Invoice has already been paid",
    });

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "cancelled",
    });

    expect(result).toEqual({ serverError: "Invoice has already been paid" });
    expect(db.campaign.findUnique).toHaveBeenCalledTimes(1);
  });

  it("throws for a target that is neither active nor cancelled", async () => {
    setCampaign("draft");
    vi.mocked(canTransition).mockReturnValueOnce(true);

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "completed",
    });

    expect(result).toEqual({
      serverError: 'Cannot transition campaign to "completed"',
    });
    expect(activateCampaign).not.toHaveBeenCalled();
    expect(cancelCampaign).not.toHaveBeenCalled();
  });

  it("rejects an unknown status at the schema boundary", async () => {
    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "archived" as never,
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.campaign.findUnique).not.toHaveBeenCalled();
  });
});
