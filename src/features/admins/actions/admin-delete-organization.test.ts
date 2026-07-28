import { beforeEach, describe, expect, it, vi } from "vitest";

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

vi.mock("@/lib/prisma", () => {
  const db = {
    organization: { findUnique: vi.fn(), delete: vi.fn() },
    brand: { findUnique: vi.fn(), delete: vi.fn() },
    creator: { findUnique: vi.fn(), delete: vi.fn() },
    campaign: { count: vi.fn(), deleteMany: vi.fn() },
    invoice: { count: vi.fn() },
    payout: { count: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn(db),
    ),
  };
  return { db };
});

import { adminDeleteOrganizationAction } from "@/features/admins/actions/admin-delete-organization";
import { db } from "@/lib/prisma";

describe("adminDeleteOrganizationAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.organization.findUnique).mockResolvedValue({
      id: "org_1",
      name: "Acme",
    } as never);
    vi.mocked(db.brand.findUnique).mockResolvedValue(null);
    vi.mocked(db.creator.findUnique).mockResolvedValue(null);
    vi.mocked(db.campaign.count).mockResolvedValue(0);
    vi.mocked(db.invoice.count).mockResolvedValue(0);
    vi.mocked(db.payout.count).mockResolvedValue(0);
    vi.mocked(db.campaign.deleteMany).mockResolvedValue({ count: 0 } as never);
    vi.mocked(db.brand.delete).mockResolvedValue({} as never);
    vi.mocked(db.creator.delete).mockResolvedValue({} as never);
    vi.mocked(db.organization.delete).mockResolvedValue({} as never);
  });

  it("rejects a missing id at the schema boundary", async () => {
    const result = await adminDeleteOrganizationAction({} as never);

    expect(result).toHaveProperty("validationErrors");
    expect(db.organization.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown organization", async () => {
    vi.mocked(db.organization.findUnique).mockResolvedValue(null);

    const result = await adminDeleteOrganizationAction({ id: "org_x" });

    expect(result?.serverError).toBe("Organization not found");
    expect(db.organization.delete).not.toHaveBeenCalled();
  });

  it("refuses a brand with active or completed campaigns, pluralized", async () => {
    vi.mocked(db.brand.findUnique).mockResolvedValue({
      id: "brand_1",
    } as never);
    vi.mocked(db.campaign.count).mockResolvedValue(2);

    const result = await adminDeleteOrganizationAction({ id: "org_1" });

    expect(result?.serverError).toBe(
      "Cannot delete organization: Has 2 active/completed campaigns",
    );
    expect(db.campaign.count).toHaveBeenCalledWith({
      where: { brandId: "brand_1", status: { in: ["active", "completed"] } },
    });
    expect(db.organization.delete).not.toHaveBeenCalled();
  });

  it("uses the singular form for one blocking campaign", async () => {
    vi.mocked(db.brand.findUnique).mockResolvedValue({
      id: "brand_1",
    } as never);
    vi.mocked(db.campaign.count).mockResolvedValue(1);

    const result = await adminDeleteOrganizationAction({ id: "org_1" });

    expect(result?.serverError).toBe(
      "Cannot delete organization: Has 1 active/completed campaign",
    );
  });

  it("refuses a brand with invoices", async () => {
    vi.mocked(db.brand.findUnique).mockResolvedValue({
      id: "brand_1",
    } as never);
    vi.mocked(db.invoice.count).mockResolvedValue(3);

    const result = await adminDeleteOrganizationAction({ id: "org_1" });

    expect(result?.serverError).toBe(
      "Cannot delete organization: Has 3 invoices",
    );
    expect(db.organization.delete).not.toHaveBeenCalled();
  });

  it("refuses a creator with active or completed campaigns", async () => {
    vi.mocked(db.creator.findUnique).mockResolvedValue({
      id: "crt_1",
    } as never);
    vi.mocked(db.campaign.count).mockResolvedValue(1);

    const result = await adminDeleteOrganizationAction({ id: "org_1" });

    expect(result?.serverError).toBe(
      "Cannot delete organization: Has 1 active/completed campaign as creator",
    );
    expect(db.campaign.count).toHaveBeenCalledWith({
      where: {
        lineItems: { some: { creatorId: "crt_1" } },
        status: { in: ["active", "completed"] },
      },
    });
  });

  it("refuses a creator with payouts", async () => {
    vi.mocked(db.creator.findUnique).mockResolvedValue({
      id: "crt_1",
    } as never);
    vi.mocked(db.payout.count).mockResolvedValue(2);

    const result = await adminDeleteOrganizationAction({ id: "org_1" });

    expect(result?.serverError).toBe(
      "Cannot delete organization: Has 2 payouts",
    );
    expect(db.creator.delete).not.toHaveBeenCalled();
  });

  it("cascades a brand delete through campaigns, brand, then organization", async () => {
    vi.mocked(db.brand.findUnique).mockResolvedValue({
      id: "brand_1",
    } as never);

    const result = await adminDeleteOrganizationAction({ id: "org_1" });

    expect(result).toEqual({ data: { type: "brand" } });
    expect(db.campaign.deleteMany).toHaveBeenCalledWith({
      where: { brandId: "brand_1" },
    });
    expect(db.brand.delete).toHaveBeenCalledWith({ where: { id: "brand_1" } });
    expect(db.organization.delete).toHaveBeenCalledWith({
      where: { id: "org_1" },
    });
    expect(db.creator.delete).not.toHaveBeenCalled();
    const campaignsOrder = vi.mocked(db.campaign.deleteMany).mock
      .invocationCallOrder[0];
    const brandOrder = vi.mocked(db.brand.delete).mock.invocationCallOrder[0];
    const orgOrder = vi.mocked(db.organization.delete).mock
      .invocationCallOrder[0];
    expect(campaignsOrder).toBeLessThan(brandOrder);
    expect(brandOrder).toBeLessThan(orgOrder);
  });

  it("cascades a creator delete before the organization", async () => {
    vi.mocked(db.creator.findUnique).mockResolvedValue({
      id: "crt_1",
    } as never);

    const result = await adminDeleteOrganizationAction({ id: "org_1" });

    expect(result).toEqual({ data: { type: "creator" } });
    expect(db.creator.delete).toHaveBeenCalledWith({ where: { id: "crt_1" } });
    expect(db.campaign.deleteMany).not.toHaveBeenCalled();
    expect(db.brand.delete).not.toHaveBeenCalled();
    const creatorOrder = vi.mocked(db.creator.delete).mock
      .invocationCallOrder[0];
    const orgOrder = vi.mocked(db.organization.delete).mock
      .invocationCallOrder[0];
    expect(creatorOrder).toBeLessThan(orgOrder);
  });

  it("deletes a bare organization with no subtype rows and returns a null type", async () => {
    const result = await adminDeleteOrganizationAction({ id: "org_1" });

    expect(result).toEqual({ data: { type: null } });
    expect(db.organization.delete).toHaveBeenCalledWith({
      where: { id: "org_1" },
    });
    expect(db.brand.delete).not.toHaveBeenCalled();
    expect(db.creator.delete).not.toHaveBeenCalled();
    expect(db.campaign.deleteMany).not.toHaveBeenCalled();
  });
});
