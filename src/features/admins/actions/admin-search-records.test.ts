import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminSearchRecordsAction } from "@/features/admins/actions/admin-search-records";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const contains = { contains: "vectorbase", mode: "insensitive" };

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.brand.findMany, [
    { organizationId: "org_b", organization: { name: "Vectorbase" } },
  ]);
  resolve(db.creator.findMany, []);
  resolve(db.campaign.findMany, [
    {
      id: "cmp_1",
      name: "Vectorbase 2.0 launch",
      brand: { organization: { name: "Vectorbase" } },
    },
  ]);
  resolve(db.invoice.findMany, [
    { id: "inv_1", stripeInvoiceNumber: null, campaign: { name: "Launch" } },
  ]);
});

describe("adminSearchRecordsAction", () => {
  it("rejects a query shorter than two characters", async () => {
    const result = await adminSearchRecordsAction({ query: " v " });

    expect(result?.validationErrors).toBeDefined();
    expect(db.brand.findMany).not.toHaveBeenCalled();
  });

  it("finds brands, creators, campaigns and invoices by name", async () => {
    const result = await adminSearchRecordsAction({ query: " vectorbase " });

    expect(db.brand.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organization: { name: contains } },
        take: 5,
      }),
    );
    expect(db.creator.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organization: { name: contains } },
      }),
    );
    expect(db.campaign.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: contains } }),
    );
    expect(db.invoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { stripeInvoiceNumber: contains },
            { campaign: { name: contains } },
          ],
        },
      }),
    );
    expect(result?.data).toEqual({
      brands: [
        { href: "/admin/brands/org_b", label: "Vectorbase", detail: null },
      ],
      creators: [],
      campaigns: [
        {
          href: "/admin/campaigns/cmp_1",
          label: "Vectorbase 2.0 launch",
          detail: "Vectorbase",
        },
      ],
      invoices: [
        { href: "/admin/invoices/inv_1", label: "Launch", detail: "Draft" },
      ],
    });
  });
});
