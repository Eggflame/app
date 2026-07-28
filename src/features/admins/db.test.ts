import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  db: {
    brand: { findUnique: vi.fn() },
    creator: { findUnique: vi.fn() },
    campaign: { count: vi.fn() },
    invoice: { count: vi.fn() },
    payout: { count: vi.fn() },
    $transaction: vi.fn(),
  },
}));

import {
  canDeleteOrganization,
  deleteOrganizationCascade,
} from "@/features/admins/db";
import { db } from "@/lib/prisma";

const tx = {
  campaign: { deleteMany: vi.fn() },
  brand: { delete: vi.fn() },
  creator: { delete: vi.fn() },
  organization: { delete: vi.fn() },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(db.brand.findUnique).mockResolvedValue(null);
  vi.mocked(db.creator.findUnique).mockResolvedValue(null);
  vi.mocked(db.campaign.count).mockResolvedValue(0 as never);
  vi.mocked(db.invoice.count).mockResolvedValue(0 as never);
  vi.mocked(db.payout.count).mockResolvedValue(0 as never);
  vi.mocked(db.$transaction).mockImplementation(
    (async (fn: (client: typeof tx) => Promise<unknown>) =>
      await fn(tx)) as never,
  );
});

describe("canDeleteOrganization", () => {
  it("looks the subtype rows up by organizationId", async () => {
    await canDeleteOrganization("org_1");

    expect(db.brand.findUnique).toHaveBeenCalledWith({
      where: { organizationId: "org_1" },
    });
    expect(db.creator.findUnique).toHaveBeenCalledWith({
      where: { organizationId: "org_1" },
    });
  });

  it("allows deletion when the org has neither a brand nor a creator row", async () => {
    const result = await canDeleteOrganization("org_1");

    expect(result).toEqual({ success: true, message: "Safe to delete" });
    expect(db.campaign.count).not.toHaveBeenCalled();
    expect(db.invoice.count).not.toHaveBeenCalled();
  });

  it("refuses a brand with active or completed campaigns", async () => {
    vi.mocked(db.brand.findUnique).mockResolvedValue({ id: "b_1" } as never);
    vi.mocked(db.campaign.count).mockResolvedValue(2 as never);

    const result = await canDeleteOrganization("org_1");

    expect(db.campaign.count).toHaveBeenCalledWith({
      where: { brandId: "b_1", status: { in: ["active", "completed"] } },
    });
    expect(result).toEqual({
      success: false,
      message: "Has 2 active/completed campaigns",
    });
    expect(db.invoice.count).not.toHaveBeenCalled();
  });

  it("singularises the brand campaign message for a count of one", async () => {
    vi.mocked(db.brand.findUnique).mockResolvedValue({ id: "b_1" } as never);
    vi.mocked(db.campaign.count).mockResolvedValue(1 as never);

    expect(await canDeleteOrganization("org_1")).toEqual({
      success: false,
      message: "Has 1 active/completed campaign",
    });
  });

  it("refuses a brand that has any invoice, regardless of status", async () => {
    vi.mocked(db.brand.findUnique).mockResolvedValue({ id: "b_1" } as never);
    vi.mocked(db.invoice.count).mockResolvedValue(1 as never);

    const result = await canDeleteOrganization("org_1");

    expect(db.invoice.count).toHaveBeenCalledWith({
      where: { brandId: "b_1" },
    });
    expect(result).toEqual({ success: false, message: "Has 1 invoice" });
  });

  it("allows a brand with only draft or cancelled campaigns and no invoices", async () => {
    vi.mocked(db.brand.findUnique).mockResolvedValue({ id: "b_1" } as never);

    expect(await canDeleteOrganization("org_1")).toEqual({
      success: true,
      message: "Safe to delete",
    });
  });

  it("refuses a creator with active or completed campaigns", async () => {
    vi.mocked(db.creator.findUnique).mockResolvedValue({ id: "c_1" } as never);
    vi.mocked(db.campaign.count).mockResolvedValue(3 as never);

    const result = await canDeleteOrganization("org_1");

    expect(db.campaign.count).toHaveBeenCalledWith({
      where: {
        lineItems: { some: { creatorId: "c_1" } },
        status: { in: ["active", "completed"] },
      },
    });
    expect(result).toEqual({
      success: false,
      message: "Has 3 active/completed campaigns as creator",
    });
    expect(db.payout.count).not.toHaveBeenCalled();
  });

  it("refuses a creator that has any payout", async () => {
    vi.mocked(db.creator.findUnique).mockResolvedValue({ id: "c_1" } as never);
    vi.mocked(db.payout.count).mockResolvedValue(4 as never);

    const result = await canDeleteOrganization("org_1");

    expect(db.payout.count).toHaveBeenCalledWith({
      where: { lineItem: { creatorId: "c_1" } },
    });
    expect(result).toEqual({ success: false, message: "Has 4 payouts" });
  });

  it("allows a clean creator", async () => {
    vi.mocked(db.creator.findUnique).mockResolvedValue({ id: "c_1" } as never);

    expect(await canDeleteOrganization("org_1")).toEqual({
      success: true,
      message: "Safe to delete",
    });
  });

  it("reports the brand blocker first when the org is both brand and creator", async () => {
    vi.mocked(db.brand.findUnique).mockResolvedValue({ id: "b_1" } as never);
    vi.mocked(db.creator.findUnique).mockResolvedValue({ id: "c_1" } as never);
    vi.mocked(db.invoice.count).mockResolvedValue(1 as never);

    expect(await canDeleteOrganization("org_1")).toEqual({
      success: false,
      message: "Has 1 invoice",
    });
    expect(db.payout.count).not.toHaveBeenCalled();
  });
});

describe("deleteOrganizationCascade", () => {
  it("deletes campaigns, then the brand, then the organisation", async () => {
    await deleteOrganizationCascade({
      organizationId: "org_1",
      brandId: "b_1",
    });

    expect(tx.campaign.deleteMany).toHaveBeenCalledWith({
      where: { brandId: "b_1" },
    });
    expect(tx.brand.delete).toHaveBeenCalledWith({ where: { id: "b_1" } });
    expect(tx.organization.delete).toHaveBeenCalledWith({
      where: { id: "org_1" },
    });
    expect(tx.campaign.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.brand.delete.mock.invocationCallOrder[0],
    );
    expect(tx.brand.delete.mock.invocationCallOrder[0]).toBeLessThan(
      tx.organization.delete.mock.invocationCallOrder[0],
    );
  });

  it("deletes the creator row before the organisation", async () => {
    await deleteOrganizationCascade({
      organizationId: "org_1",
      creatorId: "c_1",
    });

    expect(tx.creator.delete).toHaveBeenCalledWith({ where: { id: "c_1" } });
    expect(tx.creator.delete.mock.invocationCallOrder[0]).toBeLessThan(
      tx.organization.delete.mock.invocationCallOrder[0],
    );
    expect(tx.campaign.deleteMany).not.toHaveBeenCalled();
    expect(tx.brand.delete).not.toHaveBeenCalled();
  });

  it("skips the brand branch when no brandId is given", async () => {
    await deleteOrganizationCascade({ organizationId: "org_1" });

    expect(tx.campaign.deleteMany).not.toHaveBeenCalled();
    expect(tx.brand.delete).not.toHaveBeenCalled();
    expect(tx.creator.delete).not.toHaveBeenCalled();
    expect(tx.organization.delete).toHaveBeenCalledWith({
      where: { id: "org_1" },
    });
  });

  it("handles an org that is both a brand and a creator, brand branch first", async () => {
    await deleteOrganizationCascade({
      organizationId: "org_1",
      brandId: "b_1",
      creatorId: "c_1",
    });

    expect(tx.brand.delete.mock.invocationCallOrder[0]).toBeLessThan(
      tx.creator.delete.mock.invocationCallOrder[0],
    );
    expect(tx.creator.delete.mock.invocationCallOrder[0]).toBeLessThan(
      tx.organization.delete.mock.invocationCallOrder[0],
    );
  });

  it("runs the whole cascade inside a single interactive transaction", async () => {
    await deleteOrganizationCascade({
      organizationId: "org_1",
      brandId: "b_1",
    });

    expect(db.$transaction).toHaveBeenCalledOnce();
    expect(typeof vi.mocked(db.$transaction).mock.calls[0][0]).toBe("function");
  });

  it("propagates a failure from inside the transaction", async () => {
    tx.brand.delete.mockRejectedValueOnce(new Error("FK violation"));

    await expect(
      deleteOrganizationCascade({ organizationId: "org_1", brandId: "b_1" }),
    ).rejects.toThrow("FK violation");
    expect(tx.organization.delete).not.toHaveBeenCalled();
  });
});
