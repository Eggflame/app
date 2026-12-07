import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { adminSaveBillingInfoAction } from "@/features/brands/actions/admin-save-billing-info";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

const VALID_INPUT = {
  organizationId: "org_1",
  billingEmail: "billing@acme.test",
  billingAddress: {
    line1: "1 Main St",
    city: "Berlin",
    postalCode: "10115",
    country: "DE",
  },
  taxId: "DE123456789",
  taxIdType: "eu_vat",
  currency: "EUR",
  paymentTerms: 30,
};

function setBrand(overrides: Record<string, unknown> = {}) {
  resolve(db.brand.findUnique, {
    id: "brd_1",
    organizationId: "org_1",
    currency: "EUR",
    taxId: "DE123456789",
    taxIdType: "eu_vat",
    stripeCustomerId: "cus_1",
    ...overrides,
  });
}

describe("adminSaveBillingInfoAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setBrand();
    resolve(db.invoice.findFirst, null);
    resolve(db.brand.update, { id: "brd_1" });
    resolve(stripe.customers.update, {});
    resolve(stripe.customers.listTaxIds, {
      data: [],
    });
    resolve(stripe.customers.deleteTaxId, {});
    resolve(stripe.taxIds.create, {});
  });

  it("rejects an unknown brand", async () => {
    resolve(db.brand.findUnique, null);

    const result = await adminSaveBillingInfoAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Brand not found" });
    expect(stripe.customers.update).not.toHaveBeenCalled();
    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("refuses a currency change once an invoice is finalized", async () => {
    resolve(db.invoice.findFirst, {
      id: "inv_1",
    });

    const result = await adminSaveBillingInfoAction({
      ...VALID_INPUT,
      currency: "USD",
    });

    expect(result).toEqual({
      serverError:
        "Currency is locked by the first finalized invoice and cannot be changed.",
    });
    expect(stripe.customers.update).not.toHaveBeenCalled();
    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("allows a currency change while no invoice is finalized", async () => {
    const result = await adminSaveBillingInfoAction({
      ...VALID_INPUT,
      currency: "USD",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(db.invoice.findFirst).toHaveBeenCalledWith({
      where: {
        brandId: "brd_1",
        stripeInvoiceStatus: { not: null, notIn: ["draft"] },
      },
      select: { id: true },
    });
    expect(db.brand.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ currency: "USD" }),
      }),
    );
  });

  it("skips the lock query entirely when the currency is unchanged", async () => {
    await adminSaveBillingInfoAction(VALID_INPUT);

    expect(db.invoice.findFirst).not.toHaveBeenCalled();
  });

  it("syncs Stripe before writing the database", async () => {
    await adminSaveBillingInfoAction(VALID_INPUT);

    const stripeOrder = vi.mocked(stripe.customers.update).mock
      .invocationCallOrder[0];
    const dbOrder = vi.mocked(db.brand.update).mock.invocationCallOrder[0];
    expect(stripeOrder).toBeLessThan(dbOrder);
  });

  it("aborts before any database write when the Stripe sync fails", async () => {
    vi.mocked(stripe.customers.update).mockRejectedValue(
      new Error("connection reset"),
    );

    const result = await adminSaveBillingInfoAction(VALID_INPUT);

    expect(result).toMatchObject({
      serverError: expect.stringContaining("Stripe billing sync failed"),
    });
    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("maps a known Stripe error code to admin-actionable copy", async () => {
    vi.mocked(stripe.customers.update).mockRejectedValue({
      type: "StripeInvalidRequestError",
      code: "address_invalid",
      requestId: "req_123",
    });

    const result = await adminSaveBillingInfoAction(VALID_INPUT);

    expect(result).toEqual({
      serverError:
        "Stripe billing sync failed: Stripe rejected the billing address.",
    });
    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("pushes the address and email to Stripe", async () => {
    await adminSaveBillingInfoAction(VALID_INPUT);

    expect(stripe.customers.update).toHaveBeenCalledWith("cus_1", {
      address: {
        line1: "1 Main St",
        line2: "",
        city: "Berlin",
        state: "",
        postal_code: "10115",
        country: "DE",
      },
      tax_exempt: "reverse",
      email: "billing@acme.test",
    });
  });

  it("admin billing save re-creates a Tax ID that the DB has but Stripe lacks, even when the form value did not change", async () => {
    await adminSaveBillingInfoAction(VALID_INPUT);

    expect(stripe.taxIds.create).toHaveBeenCalledWith({
      type: "eu_vat",
      value: "DE123456789",
      owner: { type: "customer", customer: "cus_1" },
    });
  });

  it("billing save with an unchanged Tax ID that Stripe already holds does not delete or re-create it", async () => {
    resolve(stripe.customers.listTaxIds, {
      data: [{ id: "txi_1", type: "eu_vat", value: "DE123456789" }],
    });

    await adminSaveBillingInfoAction({ ...VALID_INPUT, taxIdType: "" });

    expect(stripe.customers.deleteTaxId).not.toHaveBeenCalled();
    expect(stripe.taxIds.create).not.toHaveBeenCalled();
  });

  it("deletes every existing Stripe tax id then recreates it on change", async () => {
    resolve(stripe.customers.listTaxIds, {
      data: [{ id: "txi_1" }, { id: "txi_2" }],
    });

    await adminSaveBillingInfoAction({
      ...VALID_INPUT,
      taxId: "DE999999999",
    });

    expect(stripe.customers.listTaxIds).toHaveBeenCalledWith("cus_1", {
      limit: 100,
    });
    expect(stripe.customers.deleteTaxId).toHaveBeenCalledWith("cus_1", "txi_1");
    expect(stripe.customers.deleteTaxId).toHaveBeenCalledWith("cus_1", "txi_2");
    expect(stripe.taxIds.create).toHaveBeenCalledWith({
      type: "eu_vat",
      value: "DE999999999",
      owner: { type: "customer", customer: "cus_1" },
    });
  });

  it("treats a tax id type change alone as a tax id change", async () => {
    resolve(stripe.customers.listTaxIds, {
      data: [{ id: "txi_1", type: "de_stn", value: "DE123456789" }],
    });

    await adminSaveBillingInfoAction(VALID_INPUT);

    expect(stripe.customers.deleteTaxId).toHaveBeenCalledWith("cus_1", "txi_1");
    expect(stripe.taxIds.create).toHaveBeenCalledOnce();
  });

  it("clears the tax id on Stripe without recreating when it is emptied", async () => {
    resolve(stripe.customers.listTaxIds, {
      data: [{ id: "txi_1" }],
    });

    const result = await adminSaveBillingInfoAction({
      ...VALID_INPUT,
      billingAddress: { ...VALID_INPUT.billingAddress, country: "US" },
      taxId: "",
      taxIdType: "",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(stripe.customers.deleteTaxId).toHaveBeenCalledWith("cus_1", "txi_1");
    expect(stripe.taxIds.create).not.toHaveBeenCalled();
    expect(db.brand.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ taxId: null, taxIdType: null }),
      }),
    );
  });

  it("swallows a failed tax id delete and continues", async () => {
    resolve(stripe.customers.listTaxIds, {
      data: [{ id: "txi_1" }],
    });
    vi.mocked(stripe.customers.deleteTaxId).mockRejectedValue(
      new Error("No such tax id"),
    );

    const result = await adminSaveBillingInfoAction({
      ...VALID_INPUT,
      taxId: "DE999999999",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(stripe.taxIds.create).toHaveBeenCalledOnce();
  });

  it("skips Stripe entirely for a brand with no Stripe customer", async () => {
    setBrand({ stripeCustomerId: null });

    const result = await adminSaveBillingInfoAction(VALID_INPUT);

    expect(result).toEqual({ data: { success: true } });
    expect(stripe.customers.update).not.toHaveBeenCalled();
    expect(db.brand.update).toHaveBeenCalledOnce();
  });

  it("writes the normalized billing payload to the database and sends line2 and state to Stripe", async () => {
    await adminSaveBillingInfoAction({
      ...VALID_INPUT,
      billingAddress: {
        ...VALID_INPUT.billingAddress,
        line2: " Floor 3 ",
        state: " BE ",
      },
      paymentTerms: 45,
    });

    expect(stripe.customers.update).toHaveBeenCalledWith("cus_1", {
      address: {
        line1: "1 Main St",
        line2: "Floor 3",
        city: "Berlin",
        state: "BE",
        postal_code: "10115",
        country: "DE",
      },
      tax_exempt: "reverse",
      email: "billing@acme.test",
    });
    expect(db.brand.update).toHaveBeenCalledWith({
      where: { id: "brd_1" },
      data: {
        billingEmail: "billing@acme.test",
        billingAddress: {
          line1: "1 Main St",
          line2: "Floor 3",
          city: "Berlin",
          state: "BE",
          postalCode: "10115",
          country: "DE",
        },
        taxId: "DE123456789",
        taxIdType: "eu_vat",
        currency: "EUR",
        paymentTerms: 45,
      },
    });
  });

  it("clears line2 and state to null in the database when submitted empty", async () => {
    await adminSaveBillingInfoAction({
      ...VALID_INPUT,
      billingAddress: {
        ...VALID_INPUT.billingAddress,
        line2: "",
        state: "   ",
      },
    });

    expect(stripe.customers.update).toHaveBeenCalledWith("cus_1", {
      address: {
        line1: "1 Main St",
        line2: "",
        city: "Berlin",
        state: "",
        postal_code: "10115",
        country: "DE",
      },
      tax_exempt: "reverse",
      email: "billing@acme.test",
    });
    expect(db.brand.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          billingAddress: {
            line1: "1 Main St",
            line2: null,
            city: "Berlin",
            state: null,
            postalCode: "10115",
            country: "DE",
          },
        }),
      }),
    );
  });

  it("maps a failed database write to a Billing info save error", async () => {
    vi.mocked(db.brand.update).mockRejectedValue(new Error("write conflict"));

    const result = await adminSaveBillingInfoAction(VALID_INPUT);

    expect(result).toMatchObject({
      serverError: expect.stringContaining("Billing info save failed"),
    });
  });

  it("requires a tax id for an EU billing country", async () => {
    const result = await adminSaveBillingInfoAction({
      ...VALID_INPUT,
      taxId: "   ",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.brand.findUnique).not.toHaveBeenCalled();
  });

  it("allows a blank tax id outside the EU", async () => {
    setBrand({ taxId: null, taxIdType: null });

    const result = await adminSaveBillingInfoAction({
      ...VALID_INPUT,
      billingAddress: { ...VALID_INPUT.billingAddress, country: "US" },
      taxId: "",
      taxIdType: "",
    });

    expect(result).toEqual({ data: { success: true } });
  });

  it("rejects payment terms outside the 1-365 day range", async () => {
    const result = await adminSaveBillingInfoAction({
      ...VALID_INPUT,
      paymentTerms: 400,
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.brand.findUnique).not.toHaveBeenCalled();
  });
});
