import { addDays } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action", () => {
  class ActionError extends Error {}
  const ctx = {
    user: { id: "usr_admin", email: "admin@eggflame.com", role: "admin" },
    session: { id: "ses_1", activeOrganizationId: "org_platform" },
    platform: { id: "plat_1", organizationId: "org_platform" },
  };
  type Handler = (args: {
    parsedInput: never;
    ctx: typeof ctx;
  }) => Promise<unknown>;
  const client = {
    inputSchema: (schema: { parse: (input: unknown) => unknown }) => ({
      action: (handler: Handler) => async (input: unknown) => {
        let parsedInput: unknown;
        try {
          parsedInput = schema.parse(input);
        } catch (error) {
          return { validationErrors: error };
        }
        try {
          return {
            data: await handler({ parsedInput: parsedInput as never, ctx }),
          };
        } catch (error) {
          if (error instanceof ActionError) {
            return { serverError: error.message };
          }
          throw error;
        }
      },
    }),
  };
  return {
    ActionError,
    actionClient: client,
    sessionActionClient: client,
    adminActionClient: client,
  };
});

vi.mock("@/lib/prisma", () => ({
  db: {
    campaign: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    brand: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn() },
    campaignLineItem: { create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    $transaction: vi.fn(),
  },
}));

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

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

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
    vi.mocked(db.brand.findUniqueOrThrow).mockResolvedValue({
      currency: "EUR",
    } as never);
    vi.mocked(db.campaign.create).mockResolvedValue(createdCampaign() as never);
    vi.mocked(db.brand.findUnique).mockResolvedValue({
      paymentTerms: 45,
      autoFinalizeInvoices: true,
    } as never);
    vi.mocked(activateCampaign).mockResolvedValue({
      kind: "activated",
      campaign: createdCampaign({ status: "active" }),
      invoice: { id: "inv_1" },
    } as never);
    vi.mocked(db.campaign.delete).mockResolvedValue({} as never);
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

  it("derives dueDate from the brand's payment terms and forwards autoFinalize", async () => {
    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      autoFinalize: true,
      dueDate: addDays(NOW, 45),
    });
  });

  it("falls back to 30-day terms and autoFinalize false when the brand row is missing", async () => {
    vi.mocked(db.brand.findUnique).mockResolvedValue(null);

    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      autoFinalize: false,
      dueDate: addDays(NOW, 30),
    });
  });

  it("falls back to 30-day terms when paymentTerms is null", async () => {
    vi.mocked(db.brand.findUnique).mockResolvedValue({
      paymentTerms: null,
      autoFinalizeInvoices: false,
    } as never);

    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      autoFinalize: false,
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
    vi.mocked(activateCampaign).mockResolvedValue({
      kind: "failed",
      reason: "Creator is not verified",
    } as never);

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
                deliverable: { create: { description: "Reel" } },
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
    vi.mocked(db.$transaction).mockResolvedValue([] as never);
    vi.mocked(db.campaign.findUniqueOrThrow).mockResolvedValue(
      createdCampaign({ name: "Renamed" }) as never,
    );
  });

  it("maps not_found to a Campaign not found error", async () => {
    vi.mocked(db.campaign.findFirst).mockResolvedValue(null);

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { name: "Renamed" },
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("maps locked to the void-the-invoice error", async () => {
    vi.mocked(db.campaign.findFirst).mockResolvedValue({
      id: "cmp_1",
      status: "active",
      lineItems: [],
    } as never);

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
    vi.mocked(db.campaign.findFirst).mockResolvedValue({
      id: "cmp_1",
      status: "draft",
      lineItems: [],
    } as never);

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
    vi.mocked(db.campaign.findFirst).mockResolvedValue({
      id: "cmp_1",
      status: "active",
      lineItems: [],
    } as never);

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { name: "Renamed" },
    });

    expect(result).toHaveProperty("data");
  });
});

describe("adminDeleteCampaignAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.campaign.delete).mockResolvedValue({} as never);
  });

  it("rejects a missing campaign", async () => {
    vi.mocked(db.campaign.findUnique).mockResolvedValue(null);

    const result = await adminDeleteCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.campaign.delete).not.toHaveBeenCalled();
  });

  it("rejects a campaign owned by another brand", async () => {
    vi.mocked(db.campaign.findUnique).mockResolvedValue({
      id: "cmp_1",
      brandId: "brd_other",
      status: "draft",
    } as never);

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
    vi.mocked(db.campaign.findUnique).mockResolvedValue({
      id: "cmp_1",
      brandId: "brd_1",
      status,
    } as never);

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
    vi.mocked(db.campaign.findUnique).mockResolvedValue(existing as never);
    vi.mocked(db.campaign.findFirst).mockResolvedValue(existing as never);

    const result = await adminDeleteCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
    });

    expect(result).toEqual({ data: existing });
    expect(db.campaign.delete).toHaveBeenCalledWith({ where: { id: "cmp_1" } });
  });

  it("errors when the scoped delete finds nothing (race)", async () => {
    vi.mocked(db.campaign.findUnique).mockResolvedValue({
      id: "cmp_1",
      brandId: "brd_1",
      status: "draft",
    } as never);
    vi.mocked(db.campaign.findFirst).mockResolvedValue(null);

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
    vi.mocked(activateCampaign).mockResolvedValue({
      kind: "activated",
      campaign: createdCampaign({ status: "active" }),
      invoice: { id: "inv_1" },
    } as never);
    vi.mocked(cancelCampaign).mockResolvedValue({ kind: "cancelled" } as never);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setCampaign(
    status: string,
    brand: Record<string, unknown> = {
      paymentTerms: 45,
      autoFinalizeInvoices: true,
    },
  ) {
    vi.mocked(db.campaign.findUnique).mockResolvedValue({
      id: "cmp_1",
      status,
      brand,
    } as never);
  }

  it("rejects a missing campaign", async () => {
    vi.mocked(db.campaign.findUnique).mockResolvedValue(null);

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
      autoFinalize: true,
      dueDate: addDays(NOW, 45),
    });
    expect(result).toMatchObject({ data: { status: "active" } });
    expect(cancelCampaign).not.toHaveBeenCalled();
  });

  it("defaults to 30-day terms when the brand has no paymentTerms", async () => {
    setCampaign("draft", { paymentTerms: null, autoFinalizeInvoices: false });

    await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      autoFinalize: false,
      dueDate: addDays(NOW, 30),
    });
  });

  it("surfaces an activation failure without deleting the campaign", async () => {
    setCampaign("draft");
    vi.mocked(activateCampaign).mockResolvedValue({
      kind: "failed",
      reason: "Brand has no Stripe customer",
    } as never);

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
    vi.mocked(cancelCampaign).mockResolvedValue({
      kind: "failed",
      reason: "Invoice has already been paid",
    } as never);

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
