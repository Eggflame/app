import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import {
  handleBrandCustomerTaxIdChanged,
  handleBrandCustomerUpdated,
} from "@/features/brands/webhooks";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

type BillingAddress = {
  line1: string;
  line2: string | null;
  city: string;
  state: string | null;
  postalCode: string;
  country: string;
};

const existingAddress: BillingAddress = {
  line1: "1 Old Street",
  line2: "Floor 2",
  city: "Berlin",
  state: "BE",
  postalCode: "10115",
  country: "DE",
};

function customer(overrides: Record<string, unknown> = {}): Stripe.Customer {
  return {
    id: "cus_1",
    email: "billing@acme.test",
    address: {
      line1: "10 New Road",
      line2: null,
      city: "Munich",
      state: null,
      postal_code: "80331",
      country: "DE",
    },
    ...overrides,
  } as unknown as Stripe.Customer;
}

function setBrand(
  row: { id: string; billingAddress: BillingAddress | null } | null,
) {
  resolve(db.brand.findFirst, row);
}

function setTaxIds(rows: { value: string; type: string }[]) {
  resolve(stripe.customers.listTaxIds, {
    data: rows,
  });
}

function updateData(): Record<string, unknown> {
  return vi.mocked(db.brand.update).mock.calls[0][0].data as Record<
    string,
    unknown
  >;
}

describe("handleBrandCustomerUpdated", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.brand.update, { id: "brand_1" });
    setTaxIds([{ value: "DE123456789", type: "eu_vat" }]);
  });

  it("resolves the brand by Stripe customer id", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });

    await handleBrandCustomerUpdated(customer());

    expect(db.brand.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { stripeCustomerId: "cus_1" } }),
    );
  });

  it("writes email, address and re-fetched tax id", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });

    await handleBrandCustomerUpdated(customer());

    expect(stripe.customers.listTaxIds).toHaveBeenCalledWith("cus_1", {
      limit: 1,
    });
    expect(db.brand.update).toHaveBeenCalledWith({
      where: { id: "brand_1" },
      data: {
        billingEmail: "billing@acme.test",
        billingAddress: {
          line1: "10 New Road",
          line2: "Floor 2",
          city: "Munich",
          state: "BE",
          postalCode: "80331",
          country: "DE",
        },
        taxId: "DE123456789",
        taxIdType: "eu_vat",
      },
    });
  });

  it("mirrors non-null line2 and state from Stripe onto the brand", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });

    await handleBrandCustomerUpdated(
      customer({
        address: {
          line1: "10 New Road",
          line2: "Suite 8",
          city: "Munich",
          state: "BY",
          postal_code: "80331",
          country: "DE",
        },
      }),
    );

    expect(updateData().billingAddress).toEqual({
      line1: "10 New Road",
      line2: "Suite 8",
      city: "Munich",
      state: "BY",
      postalCode: "80331",
      country: "DE",
    });
  });

  it("clears line2 and state when Stripe cleared them, and keeps stored required fields", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });

    await handleBrandCustomerUpdated(
      customer({
        address: {
          line1: null,
          line2: null,
          city: null,
          state: null,
          postal_code: null,
          country: null,
        },
      }),
    );

    expect(updateData().billingAddress).toEqual({
      ...existingAddress,
      line2: null,
      state: null,
    });
  });

  it("falls back to empty strings when neither Stripe nor the brand has an address", async () => {
    setBrand({ id: "brand_1", billingAddress: null });

    await handleBrandCustomerUpdated(
      customer({
        address: {
          line1: null,
          line2: null,
          city: null,
          state: null,
          postal_code: null,
          country: null,
        },
      }),
    );

    expect(updateData().billingAddress).toEqual({
      line1: "",
      line2: null,
      city: "",
      state: null,
      postalCode: "",
      country: "",
    });
  });

  it("leaves billingAddress untouched when the customer has no address", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });

    await handleBrandCustomerUpdated(customer({ address: null }));

    expect("billingAddress" in updateData()).toBe(false);
  });

  it("leaves billingEmail untouched when the customer email is null", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });

    await handleBrandCustomerUpdated(customer({ email: null }));

    expect("billingEmail" in updateData()).toBe(false);
  });

  it("clears the brand tax id when Stripe reports none", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });
    setTaxIds([]);

    await handleBrandCustomerUpdated(customer());

    expect(updateData()).toMatchObject({ taxId: null, taxIdType: null });
  });

  it("ignores the brand and skips Stripe when no brand matches", async () => {
    setBrand(null);

    await handleBrandCustomerUpdated(customer());

    expect(stripe.customers.listTaxIds).not.toHaveBeenCalled();
    expect(db.brand.update).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      { customerId: "cus_1" },
      "customer.updated: no matching brand, ignoring",
    );
  });

  it("swallows a tax-id list failure and still writes the other fields", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });
    vi.mocked(stripe.customers.listTaxIds).mockRejectedValue(
      new Error("stripe down"),
    );

    await handleBrandCustomerUpdated(customer());

    const data = updateData();
    expect("taxId" in data).toBe(false);
    expect("taxIdType" in data).toBe(false);
    expect(data).toMatchObject({ billingEmail: "billing@acme.test" });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: "cus_1" }),
      "customer.updated: failed to list tax ids",
    );
  });

  it("skips the write entirely only when the tax fetch fails and nothing else changed", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });
    vi.mocked(stripe.customers.listTaxIds).mockRejectedValue(
      new Error("stripe down"),
    );

    await handleBrandCustomerUpdated(customer({ email: null, address: null }));

    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("always writes when the tax fetch succeeds, even with no email or address", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });
    setTaxIds([]);

    await handleBrandCustomerUpdated(customer({ email: null, address: null }));

    expect(db.brand.update).toHaveBeenCalledWith({
      where: { id: "brand_1" },
      data: { taxId: null, taxIdType: null },
    });
  });

  it("propagates a brand lookup failure so Stripe retries", async () => {
    vi.mocked(db.brand.findFirst).mockRejectedValue(new Error("db down"));

    await expect(handleBrandCustomerUpdated(customer())).rejects.toThrow(
      "db down",
    );
  });

  it("propagates a brand write failure so Stripe retries", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });
    vi.mocked(db.brand.update).mockRejectedValue(new Error("write failed"));

    await expect(handleBrandCustomerUpdated(customer())).rejects.toThrow(
      "write failed",
    );
  });
});

function taxIdEvent(overrides: Record<string, unknown> = {}): Stripe.TaxId {
  return {
    id: "txi_1",
    customer: "cus_1",
    type: "eu_vat",
    value: "DE123456789",
    ...overrides,
  } as unknown as Stripe.TaxId;
}

describe("handleBrandCustomerTaxIdChanged", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.brand.update, { id: "brand_1" });
    setTaxIds([{ value: "DE123456789", type: "eu_vat" }]);
  });

  it("mirrors the customer's first tax id onto the brand", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });

    await handleBrandCustomerTaxIdChanged(taxIdEvent());

    expect(db.brand.update).toHaveBeenCalledWith({
      where: { id: "brand_1" },
      data: { taxId: "DE123456789", taxIdType: "eu_vat" },
    });
  });

  it("accepts an expanded customer object on the event", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });

    await handleBrandCustomerTaxIdChanged(
      taxIdEvent({ customer: { id: "cus_1", object: "customer" } }),
    );

    expect(db.brand.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { stripeCustomerId: "cus_1" } }),
    );
    expect(stripe.customers.listTaxIds).toHaveBeenCalledWith("cus_1", {
      limit: 1,
    });
  });

  it("clears both fields when the last tax id was deleted", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });
    setTaxIds([]);

    await handleBrandCustomerTaxIdChanged(taxIdEvent());

    expect(db.brand.update).toHaveBeenCalledWith({
      where: { id: "brand_1" },
      data: { taxId: null, taxIdType: null },
    });
  });

  it("writes the surviving tax id rather than the deleted one", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });
    setTaxIds([{ value: "FR987654321", type: "eu_vat" }]);

    await handleBrandCustomerTaxIdChanged(
      taxIdEvent({ value: "DE123456789", type: "eu_vat" }),
    );

    expect(updateData()).toEqual({ taxId: "FR987654321", taxIdType: "eu_vat" });
  });

  it("no-ops when the event carries no customer", async () => {
    await handleBrandCustomerTaxIdChanged(taxIdEvent({ customer: null }));

    expect(db.brand.findFirst).not.toHaveBeenCalled();
    expect(stripe.customers.listTaxIds).not.toHaveBeenCalled();
    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("no-ops silently when no brand matches the customer", async () => {
    setBrand(null);

    await handleBrandCustomerTaxIdChanged(taxIdEvent());

    expect(stripe.customers.listTaxIds).not.toHaveBeenCalled();
    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("propagates a tax-id list failure instead of swallowing it", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });
    vi.mocked(stripe.customers.listTaxIds).mockRejectedValue(
      new Error("stripe down"),
    );

    await expect(handleBrandCustomerTaxIdChanged(taxIdEvent())).rejects.toThrow(
      "stripe down",
    );
    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("propagates a brand write failure so Stripe retries", async () => {
    setBrand({ id: "brand_1", billingAddress: existingAddress });
    vi.mocked(db.brand.update).mockRejectedValue(new Error("write failed"));

    await expect(handleBrandCustomerTaxIdChanged(taxIdEvent())).rejects.toThrow(
      "write failed",
    );
  });
});
