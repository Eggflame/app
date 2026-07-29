import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminDeleteOrganizationAction } from "@/features/admins/actions/admin-delete-organization";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

describe("adminDeleteOrganizationAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.organization.findUnique, {
      id: "org_1",
      name: "Acme",
    });
    resolve(db.brand.findUnique, null);
    resolve(db.creator.findUnique, null);
    resolve(db.campaign.count, 0);
    resolve(db.invoice.count, 0);
    resolve(db.payout.count, 0);
    resolve(db.campaign.deleteMany, { count: 0 });
    resolve(db.brand.delete, {});
    resolve(db.creator.delete, {});
    resolve(db.organization.delete, {});
  });

  it("rejects a missing id at the schema boundary", async () => {
    const result = await adminDeleteOrganizationAction({} as never);

    expect(result).toHaveProperty("validationErrors");
    expect(db.organization.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown organization", async () => {
    resolve(db.organization.findUnique, null);

    const result = await adminDeleteOrganizationAction({ id: "org_x" });

    expect(result?.serverError).toBe("Organization not found");
    expect(db.organization.delete).not.toHaveBeenCalled();
  });

  it("refuses a brand with active or completed campaigns, pluralized", async () => {
    resolve(db.brand.findUnique, {
      id: "brand_1",
    });
    resolve(db.campaign.count, 2);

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
    resolve(db.brand.findUnique, {
      id: "brand_1",
    });
    resolve(db.campaign.count, 1);

    const result = await adminDeleteOrganizationAction({ id: "org_1" });

    expect(result?.serverError).toBe(
      "Cannot delete organization: Has 1 active/completed campaign",
    );
  });

  it("refuses a brand with invoices", async () => {
    resolve(db.brand.findUnique, {
      id: "brand_1",
    });
    resolve(db.invoice.count, 3);

    const result = await adminDeleteOrganizationAction({ id: "org_1" });

    expect(result?.serverError).toBe(
      "Cannot delete organization: Has 3 invoices",
    );
    expect(db.organization.delete).not.toHaveBeenCalled();
  });

  it("refuses a creator with active or completed campaigns", async () => {
    resolve(db.creator.findUnique, {
      id: "crt_1",
    });
    resolve(db.campaign.count, 1);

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
    resolve(db.creator.findUnique, {
      id: "crt_1",
    });
    resolve(db.payout.count, 2);

    const result = await adminDeleteOrganizationAction({ id: "org_1" });

    expect(result?.serverError).toBe(
      "Cannot delete organization: Has 2 payouts",
    );
    expect(db.creator.delete).not.toHaveBeenCalled();
  });

  it("cascades a brand delete through campaigns, brand, then organization", async () => {
    resolve(db.brand.findUnique, {
      id: "brand_1",
    });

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
    resolve(db.creator.findUnique, {
      id: "crt_1",
    });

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

  it("rejects non-admin actors", async () => {
    setActor({ role: "user" });

    const result = await adminDeleteOrganizationAction({ id: "org_1" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.organization.findUnique).not.toHaveBeenCalled();
  });
});
