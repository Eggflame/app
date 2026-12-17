import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";
import {
  createStripeCustomer,
  createStripeTaxId,
  getFirstStripeTaxId,
  syncBillingToStripe,
  updateStripeBillingDetails,
} from "./stripe";

function address(overrides: Record<string, unknown> = {}) {
  return {
    line1: "Main St 1",
    city: "Amsterdam",
    postalCode: "1011 AB",
    country: "NL",
    ...overrides,
  };
}

function stripeInvalidRequest(code: string, message: string) {
  return new Stripe.errors.StripeInvalidRequestError({
    message,
    code,
    type: "invalid_request_error",
    headers: {},
    statusCode: 400,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  resolve(stripe.customers.listTaxIds, {
    data: [],
  });
  resolve(stripe.customers.deleteTaxId, {});
});

describe("updateStripeBillingDetails", () => {
  it("maps the billing address onto Stripe's shape", async () => {
    await updateStripeBillingDetails(
      "cus_1",
      address({ line2: "Unit 4", state: "NH" }),
    );

    expect(stripe.customers.update).toHaveBeenCalledWith("cus_1", {
      address: {
        line1: "Main St 1",
        line2: "Unit 4",
        city: "Amsterdam",
        state: "NH",
        postal_code: "1011 AB",
        country: "NL",
      },
      tax_exempt: "none",
    });
  });

  it("marks a non-Dutch EU customer as reverse-charge tax exempt", async () => {
    await updateStripeBillingDetails("cus_1", address({ country: "de" }));

    expect(stripe.customers.update).toHaveBeenCalledWith(
      "cus_1",
      expect.objectContaining({ tax_exempt: "reverse" }),
    );
  });

  it("does not exempt a non-EU customer", async () => {
    await updateStripeBillingDetails("cus_1", address({ country: "US" }));

    expect(stripe.customers.update).toHaveBeenCalledWith(
      "cus_1",
      expect.objectContaining({ tax_exempt: "none" }),
    );
  });

  it("sends empty and missing line2/state as empty strings so Stripe clears them", async () => {
    await updateStripeBillingDetails(
      "cus_1",
      address({ line2: "", state: "   " }),
    );

    expect(stripe.customers.update).toHaveBeenLastCalledWith(
      "cus_1",
      expect.objectContaining({
        address: expect.objectContaining({ line2: "", state: "" }),
      }),
    );

    await updateStripeBillingDetails(
      "cus_1",
      address({ line2: null, state: undefined }),
    );

    expect(stripe.customers.update).toHaveBeenLastCalledWith(
      "cus_1",
      expect.objectContaining({
        address: expect.objectContaining({ line2: "", state: "" }),
      }),
    );
  });

  it("includes the email only when truthy", async () => {
    await updateStripeBillingDetails("cus_1", address(), "billing@acme.com");
    expect(stripe.customers.update).toHaveBeenLastCalledWith(
      "cus_1",
      expect.objectContaining({ email: "billing@acme.com" }),
    );

    await updateStripeBillingDetails("cus_1", address(), null);
    expect(stripe.customers.update).toHaveBeenLastCalledWith(
      "cus_1",
      expect.not.objectContaining({ email: expect.anything() }),
    );

    await updateStripeBillingDetails("cus_1", address(), "");
    expect(stripe.customers.update).toHaveBeenLastCalledWith(
      "cus_1",
      expect.not.objectContaining({ email: expect.anything() }),
    );
  });
});

describe("createStripeCustomer", () => {
  it("creates the customer with the currency recorded in metadata only", async () => {
    resolve(stripe.customers.create, {
      id: "cus_new",
    });

    const result = await createStripeCustomer({
      slug: "acme",
      email: "billing@acme.com",
      name: "Acme",
      billingAddress: address({ line2: "Unit 4", state: "NH" }),
      currency: "USD",
    });

    expect(stripe.customers.create).toHaveBeenCalledWith(
      {
        email: "billing@acme.com",
        name: "Acme",
        address: {
          line1: "Main St 1",
          line2: "Unit 4",
          city: "Amsterdam",
          state: "NH",
          postal_code: "1011 AB",
          country: "NL",
        },
        tax_exempt: "none",
        metadata: { currency: "USD" },
      },
      { idempotencyKey: "brand-acme-customer-ad50403a8060" },
    );
    expect(result).toEqual({ id: "cus_new" });
  });

  it("creates a non-Dutch EU customer as reverse-charge tax exempt", async () => {
    resolve(stripe.customers.create, {});

    await createStripeCustomer({
      slug: "acme",
      email: "billing@acme.de",
      name: "Acme GmbH",
      billingAddress: address({ country: "DE" }),
      currency: "EUR",
    });

    expect(stripe.customers.create).toHaveBeenCalledWith(
      expect.objectContaining({ tax_exempt: "reverse" }),
      {
        idempotencyKey: expect.stringMatching(
          /^brand-acme-customer-[0-9a-f]{12}$/,
        ),
      },
    );
  });

  it("turns empty and whitespace-only line2/state into undefined", async () => {
    resolve(stripe.customers.create, {});

    await createStripeCustomer({
      slug: "acme",
      email: "billing@acme.com",
      name: "Acme",
      billingAddress: address({ line2: "", state: "   " }),
      currency: "EUR",
    });

    expect(stripe.customers.create).toHaveBeenCalledWith(
      expect.objectContaining({
        address: expect.objectContaining({
          line2: undefined,
          state: undefined,
        }),
      }),
      {
        idempotencyKey: expect.stringMatching(
          /^brand-acme-customer-[0-9a-f]{12}$/,
        ),
      },
    );
  });
});

describe("the brand customer key", () => {
  it("is the same for the same details and differs when a detail changes", async () => {
    const input = {
      slug: "acme",
      email: "billing@acme.com",
      name: "Acme",
      billingAddress: address(),
      currency: "EUR",
    };

    await createStripeCustomer(input);
    await createStripeCustomer(input);
    await createStripeCustomer({ ...input, email: "changed@acme.com" });

    const keys = vi
      .mocked(stripe.customers.create)
      .mock.calls.map((call) => call[1]?.idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });
});

describe("getFirstStripeTaxId", () => {
  it("lists at most one tax id and maps value and type", async () => {
    resolve(stripe.customers.listTaxIds, {
      data: [{ id: "txi_1", value: "NL123", type: "eu_vat" }],
    });

    expect(await getFirstStripeTaxId("cus_1")).toEqual({
      value: "NL123",
      type: "eu_vat",
    });
    expect(stripe.customers.listTaxIds).toHaveBeenCalledWith("cus_1", {
      limit: 1,
    });
  });

  it("returns null when the customer has no tax ids", async () => {
    expect(await getFirstStripeTaxId("cus_1")).toBeNull();
  });
});

describe("createStripeTaxId", () => {
  it("uses the explicit tax id type when provided", async () => {
    resolve(stripe.taxIds.create, {
      id: "txi_1",
    });

    const result = await createStripeTaxId("cus_1", "ESX123", "ES", "es_cif");

    expect(stripe.taxIds.create).toHaveBeenCalledWith({
      type: "es_cif",
      value: "ESX123",
      owner: { type: "customer", customer: "cus_1" },
    });
    expect(result).toEqual({ id: "txi_1" });
  });

  it("falls back to the country's first mapped type", async () => {
    resolve(stripe.taxIds.create, {});

    await createStripeTaxId("cus_1", "DE123", "DE");

    expect(stripe.taxIds.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: "eu_vat", value: "DE123" }),
    );
  });

  it("warns and returns null for an unsupported country with a tax id", async () => {
    expect(await createStripeTaxId("cus_1", "XX123", "XX")).toBeNull();
    expect(stripe.taxIds.create).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      "Tax ID provided for unsupported country: XX",
    );
  });

  it("returns null silently for an unsupported country with an empty tax id", async () => {
    expect(await createStripeTaxId("cus_1", "", "XX")).toBeNull();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("swallows the tax_id_already_exists Stripe error code", async () => {
    vi.mocked(stripe.taxIds.create).mockRejectedValue(
      stripeInvalidRequest("tax_id_already_exists", "duplicate"),
    );

    expect(await createStripeTaxId("cus_1", "DE123", "DE")).toBeNull();
    expect(logger.info).toHaveBeenCalledWith(
      "Tax ID already exists for customer cus_1, skipping",
    );
  });

  it("swallows a Stripe error whose message mentions 'already exists'", async () => {
    vi.mocked(stripe.taxIds.create).mockRejectedValue(
      stripeInvalidRequest("other_code", "This tax ID already exists."),
    );

    expect(await createStripeTaxId("cus_1", "DE123", "DE")).toBeNull();
  });

  it("rethrows other Stripe errors", async () => {
    vi.mocked(stripe.taxIds.create).mockRejectedValue(
      stripeInvalidRequest("invalid_tax_id", "The tax ID is invalid"),
    );

    await expect(createStripeTaxId("cus_1", "bad", "DE")).rejects.toThrow(
      "The tax ID is invalid",
    );
  });

  it("rethrows non-Stripe errors", async () => {
    vi.mocked(stripe.taxIds.create).mockRejectedValue(
      new Error("network blip"),
    );

    await expect(createStripeTaxId("cus_1", "DE123", "DE")).rejects.toThrow(
      "network blip",
    );
  });
});

describe("syncBillingToStripe", () => {
  beforeEach(() => {
    resolve(stripe.customers.listTaxIds, { data: [] });
  });

  it("deletes all existing tax ids and recreates the new one", async () => {
    resolve(stripe.customers.listTaxIds, {
      data: [{ id: "txi_old_1" }, { id: "txi_old_2" }],
    });
    resolve(stripe.taxIds.create, {});

    await syncBillingToStripe("cus_1", address(), "NL123", null, "eu_vat");

    expect(stripe.customers.listTaxIds).toHaveBeenCalledWith("cus_1", {
      limit: 100,
    });
    expect(stripe.customers.deleteTaxId).toHaveBeenCalledWith(
      "cus_1",
      "txi_old_1",
    );
    expect(stripe.customers.deleteTaxId).toHaveBeenCalledWith(
      "cus_1",
      "txi_old_2",
    );
    expect(stripe.taxIds.create).toHaveBeenCalledWith({
      type: "eu_vat",
      value: "NL123",
      owner: { type: "customer", customer: "cus_1" },
    });
  });

  it("deletes without recreating when the new tax id is empty", async () => {
    resolve(stripe.customers.listTaxIds, {
      data: [{ id: "txi_old" }],
    });

    await syncBillingToStripe("cus_1", address(), null);

    expect(stripe.customers.deleteTaxId).toHaveBeenCalledTimes(1);
    expect(stripe.taxIds.create).not.toHaveBeenCalled();
  });

  it("continues past individual tax id deletion failures with a warning", async () => {
    resolve(stripe.customers.listTaxIds, {
      data: [{ id: "txi_a" }, { id: "txi_b" }],
    });
    vi.mocked(stripe.customers.deleteTaxId)
      .mockRejectedValueOnce(new Error("gone"))
      .mockResolvedValueOnce({} as never);
    resolve(stripe.taxIds.create, {});

    await syncBillingToStripe("cus_1", address(), "NL123", null, "eu_vat");

    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ stripeCustomerId: "cus_1", taxIdId: "txi_a" }),
      "Failed to delete existing Stripe tax id; continuing",
    );
    expect(stripe.taxIds.create).toHaveBeenCalledTimes(1);
  });

  it("resolves the recreated tax id type from the billing address country", async () => {
    resolve(stripe.taxIds.create, {});

    await syncBillingToStripe("cus_1", address({ country: "GB" }), "GB123");

    expect(stripe.taxIds.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: "gb_vat", value: "GB123" }),
    );
  });

  it("a refused Tax ID edit keeps the old Tax ID on Stripe", async () => {
    resolve(stripe.customers.listTaxIds, {
      data: [{ id: "txi_old", value: "DE123456789", type: "eu_vat" }],
    });
    vi.mocked(stripe.taxIds.create).mockRejectedValue(new Error("invalid"));

    await expect(
      syncBillingToStripe("cus_1", address({ country: "DE" }), "DEbad"),
    ).rejects.toThrow("invalid");

    expect(stripe.customers.deleteTaxId).not.toHaveBeenCalled();
  });

  it("deletes the old Tax IDs only after the new one is created", async () => {
    resolve(stripe.customers.listTaxIds, {
      data: [{ id: "txi_old", value: "DE123456789", type: "eu_vat" }],
    });
    resolve(stripe.taxIds.create, {});

    await syncBillingToStripe(
      "cus_1",
      address({ country: "DE" }),
      "DE987654321",
    );

    expect(
      vi.mocked(stripe.taxIds.create).mock.invocationCallOrder[0],
    ).toBeLessThan(
      vi.mocked(stripe.customers.deleteTaxId).mock.invocationCallOrder[0],
    );
    expect(stripe.customers.deleteTaxId).toHaveBeenCalledWith(
      "cus_1",
      "txi_old",
    );
  });
});
