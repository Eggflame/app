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

vi.mock("@/lib/prisma", () => ({
  db: {
    brand: { findUnique: vi.fn(), update: vi.fn() },
    invoice: { findFirst: vi.fn() },
  },
}));

vi.mock("@/lib/stripe", () => ({
  stripe: {
    customers: {
      update: vi.fn(),
      listTaxIds: vi.fn(),
      deleteTaxId: vi.fn(),
    },
    taxIds: { create: vi.fn() },
  },
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { adminSaveBillingInfoAction } from "@/features/brands/actions/admin-save-billing-info";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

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
  autoFinalizeInvoices: false,
};

function setBrand(overrides: Record<string, unknown> = {}) {
  vi.mocked(db.brand.findUnique).mockResolvedValue({
    id: "brd_1",
    organizationId: "org_1",
    currency: "EUR",
    taxId: "DE123456789",
    taxIdType: "eu_vat",
    stripeCustomerId: "cus_1",
    ...overrides,
  } as never);
}

describe("adminSaveBillingInfoAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setBrand();
    vi.mocked(db.invoice.findFirst).mockResolvedValue(null);
    vi.mocked(db.brand.update).mockResolvedValue({ id: "brd_1" } as never);
    vi.mocked(stripe.customers.update).mockResolvedValue({} as never);
    vi.mocked(stripe.customers.listTaxIds).mockResolvedValue({
      data: [],
    } as never);
    vi.mocked(stripe.customers.deleteTaxId).mockResolvedValue({} as never);
    vi.mocked(stripe.taxIds.create).mockResolvedValue({} as never);
  });

  it("rejects an unknown brand", async () => {
    vi.mocked(db.brand.findUnique).mockResolvedValue(null);

    const result = await adminSaveBillingInfoAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Brand not found" });
    expect(stripe.customers.update).not.toHaveBeenCalled();
    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("refuses a currency change once an invoice is finalized", async () => {
    vi.mocked(db.invoice.findFirst).mockResolvedValue({
      id: "inv_1",
    } as never);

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
        line2: undefined,
        city: "Berlin",
        state: undefined,
        postal_code: "10115",
        country: "DE",
      },
      email: "billing@acme.test",
    });
  });

  it("leaves Stripe tax ids untouched when the tax id is unchanged", async () => {
    await adminSaveBillingInfoAction(VALID_INPUT);

    expect(stripe.customers.listTaxIds).not.toHaveBeenCalled();
    expect(stripe.customers.deleteTaxId).not.toHaveBeenCalled();
    expect(stripe.taxIds.create).not.toHaveBeenCalled();
  });

  it("deletes every existing Stripe tax id then recreates it on change", async () => {
    vi.mocked(stripe.customers.listTaxIds).mockResolvedValue({
      data: [{ id: "txi_1" }, { id: "txi_2" }],
    } as never);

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
    setBrand({ taxIdType: null });

    await adminSaveBillingInfoAction(VALID_INPUT);

    expect(stripe.customers.listTaxIds).toHaveBeenCalledOnce();
    expect(stripe.taxIds.create).toHaveBeenCalledOnce();
  });

  it("clears the tax id on Stripe without recreating when it is emptied", async () => {
    vi.mocked(stripe.customers.listTaxIds).mockResolvedValue({
      data: [{ id: "txi_1" }],
    } as never);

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
    vi.mocked(stripe.customers.listTaxIds).mockResolvedValue({
      data: [{ id: "txi_1" }],
    } as never);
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

  it("writes the normalized billing payload to the database", async () => {
    await adminSaveBillingInfoAction({
      ...VALID_INPUT,
      billingAddress: {
        ...VALID_INPUT.billingAddress,
        line2: "Floor 3",
        state: "BE",
      },
      paymentTerms: 45,
      autoFinalizeInvoices: true,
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
        autoFinalizeInvoices: true,
      },
    });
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
