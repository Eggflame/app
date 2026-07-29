import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import {
  getAllBrands,
  getBrandDetail,
  getBrandsForCampaignCreate,
  getBrandsWithBillingSummary,
  isBrandCurrencyLocked,
} from "@/features/brands/db";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.invoice.findFirst, null);
  resolve(db.brand.findMany, []);
  resolve(db.organization.findFirst, null);
});

describe("isBrandCurrencyLocked", () => {
  it("queries for any invoice that has left the draft state", async () => {
    await isBrandCurrencyLocked("b_1");

    expect(db.invoice.findFirst).toHaveBeenCalledWith({
      where: {
        brandId: "b_1",
        stripeInvoiceStatus: { not: null, notIn: ["draft"] },
      },
      select: { id: true },
    });
  });

  it("is locked once a finalized invoice exists", async () => {
    resolve(db.invoice.findFirst, { id: "inv_1" });

    expect(await isBrandCurrencyLocked("b_1")).toBe(true);
  });

  it("is unlocked when the query finds nothing", async () => {
    expect(await isBrandCurrencyLocked("b_1")).toBe(false);
  });
});

describe("getBrandsWithBillingSummary", () => {
  it("restricts the embedded invoices to the unpaid Stripe statuses", async () => {
    await getBrandsWithBillingSummary();

    expect(vi.mocked(db.brand.findMany).mock.calls[0][0]).toMatchObject({
      select: {
        currency: true,
        invoices: {
          where: {
            stripeInvoiceStatus: { in: ["open", "uncollectible"] },
          },
          select: {
            stripeInvoiceAmountDue: true,
            stripeInvoiceAmountPaid: true,
          },
        },
      },
    });
  });

  it("returns the rows untouched", async () => {
    const rows = [{ currency: "EUR", invoices: [] }];
    resolve(db.brand.findMany, rows);

    expect(await getBrandsWithBillingSummary()).toBe(rows);
  });
});

describe("getAllBrands", () => {
  it("flattens the organisation name onto the brand id", async () => {
    resolve(db.brand.findMany, [
      { id: "b_1", organization: { name: "Acme" } },
      { id: "b_2", organization: { name: "Zephyr" } },
    ]);

    expect(await getAllBrands()).toEqual([
      { id: "b_1", name: "Acme" },
      { id: "b_2", name: "Zephyr" },
    ]);
  });

  it("orders by organisation name ascending", async () => {
    await getAllBrands();

    expect(vi.mocked(db.brand.findMany).mock.calls[0][0]).toMatchObject({
      orderBy: { organization: { name: "asc" } },
    });
  });
});

describe("getBrandsForCampaignCreate", () => {
  it("flattens name and slug and keeps the billing fields", async () => {
    resolve(db.brand.findMany, [
      {
        id: "b_1",
        organizationId: "org_1",
        currency: "GBP",
        stripeCustomerId: "cus_1",
        taxId: "GB123",
        billingAddress: { line1: "1 High St" },
        organization: { name: "Acme", slug: "acme" },
      },
    ]);

    expect(await getBrandsForCampaignCreate()).toEqual([
      {
        id: "b_1",
        organizationId: "org_1",
        name: "Acme",
        slug: "acme",
        currency: "GBP",
        stripeCustomerId: "cus_1",
        taxId: "GB123",
        billingAddress: { line1: "1 High St" },
      },
    ]);
  });

  it("drops the nested organization object from the result shape", async () => {
    resolve(db.brand.findMany, [
      {
        id: "b_1",
        organizationId: "org_1",
        currency: "EUR",
        stripeCustomerId: null,
        taxId: null,
        billingAddress: null,
        organization: { name: "Acme", slug: "acme" },
      },
    ]);

    const [row] = await getBrandsForCampaignCreate();
    expect("organization" in row).toBe(false);
  });
});

describe("getBrandDetail", () => {
  it("returns null when the organisation is not found", async () => {
    expect(await getBrandDetail("org_1")).toBeNull();
    expect(db.organization.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "org_1", brand: { isNot: null } },
      }),
    );
  });

  it("returns null when the organisation exists but carries no brand row", async () => {
    resolve(db.organization.findFirst, {
      id: "org_1",
      brand: null,
    });

    expect(await getBrandDetail("org_1")).toBeNull();
  });

  it("reshapes campaign line items down to a creator name", async () => {
    resolve(db.organization.findFirst, {
      id: "org_1",
      name: "Acme",
      brand: {
        id: "b_1",
        currency: "EUR",
        campaigns: [
          {
            id: "cmp_1",
            name: "Spring",
            status: "active",
            createdAt: new Date("2026-01-01"),
            lineItems: [
              { creator: { organization: { name: "Ada" } } },
              { creator: null },
            ],
          },
        ],
      },
      members: [],
    });

    const detail = await getBrandDetail("org_1");

    expect(detail).toMatchObject({
      id: "org_1",
      brand: {
        id: "b_1",
        currency: "EUR",
        campaigns: [
          {
            id: "cmp_1",
            name: "Spring",
            status: "active",
            lineItems: [{ creator: { name: "Ada" } }, { creator: null }],
          },
        ],
      },
    });
  });

  it("keeps sibling organisation fields such as members", async () => {
    resolve(db.organization.findFirst, {
      id: "org_1",
      name: "Acme",
      brand: { id: "b_1", campaigns: [] },
      members: [{ id: "m_1", user: { email: "a@b.com" } }],
    });

    const detail = await getBrandDetail("org_1");

    expect(detail?.members).toEqual([
      { id: "m_1", user: { email: "a@b.com" } },
    ]);
  });
});
