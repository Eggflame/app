import { APIError } from "better-auth/api";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");

vi.mock("@/lib/auth", () => ({
  auth: { api: { createUser: vi.fn(), createOrganization: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("@/lib/logger");
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { adminCreateBrandAction } from "@/features/brands/actions/admin-create-brand";
import { handleBrandCustomerUpdated } from "@/features/brands/webhooks";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { setActor } from "@/test/actor";
import { loggedText, resolve } from "@/test/helpers";

const VALID_INPUT = {
  name: "Acme Studios",
  ownerEmail: "owner@acme.test",
  ownerName: "Owner Person",
  billingEmail: "billing@acme.test",
  currency: "EUR",
  billingAddress: {
    line1: "1 Main St",
    city: "Amsterdam",
    postalCode: "1011AB",
    country: "NL",
  },
  paymentTerms: 30,
};

describe("adminCreateBrandAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.organization.findUnique, null);
    resolve(auth.api.createUser, {
      user: { id: "usr_1", email: "owner@acme.test" },
    });
    resolve(auth.api.createOrganization, {
      id: "org_1",
      slug: "acme-studios",
    });
    resolve(stripe.customers.create, {
      id: "cus_1",
    });
    resolve(db.brand.create, { id: "brd_1" });
  });

  it("creates the Stripe customer, user, organization and brand in order", async () => {
    await adminCreateBrandAction(VALID_INPUT);

    expect(redirect).toHaveBeenCalledWith("/admin/brands/org_1");
    const [stripeOrder, userOrder, orgOrder, brandOrder] = [
      stripe.customers.create,
      auth.api.createUser,
      auth.api.createOrganization,
      db.brand.create,
    ].map((fn) => vi.mocked(fn).mock.invocationCallOrder[0]);
    expect(stripeOrder).toBeLessThan(userOrder);
    expect(userOrder).toBeLessThan(orgOrder);
    expect(orgOrder).toBeLessThan(brandOrder);
  });

  it.each([
    [
      "a brand created with a DE VAT ID has that Tax ID on its Stripe customer",
      "DE",
      "DE123456789",
    ],
    [
      "a brand created with an NL VAT ID has that Tax ID on its Stripe customer",
      "NL",
      "NL123456789B01",
    ],
  ])("%s", async (_name, country, taxId) => {
    await adminCreateBrandAction({
      ...VALID_INPUT,
      billingAddress: { ...VALID_INPUT.billingAddress, country },
      taxId,
      taxIdType: "",
    });

    expect(stripe.customers.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tax_id_data: [{ type: "eu_vat", value: taxId }],
      }),
    );
    expect(db.brand.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ taxId, stripeCustomerId: "cus_1" }),
    });
  });

  it("customer.updated after the first draft invoice keeps the brand's Tax ID", async () => {
    await adminCreateBrandAction({ ...VALID_INPUT, taxId: "NL123456789B01" });
    const [params] = vi.mocked(stripe.customers.create).mock.calls[0];
    resolve(stripe.customers.listTaxIds, {
      data: params?.tax_id_data?.map((d) => ({ ...d })) ?? [],
    });
    resolve(db.brand.findFirst, { id: "brd_1", billingAddress: null });
    resolve(db.brand.update, { id: "brd_1" });

    await handleBrandCustomerUpdated({
      id: "cus_1",
      email: "billing@acme.test",
      address: null,
    } as never);

    expect(db.brand.update).toHaveBeenCalledWith({
      where: { id: "brd_1" },
      data: expect.objectContaining({
        taxId: "NL123456789B01",
        taxIdType: "eu_vat",
      }),
    });
  });

  it("a brand created without a Tax ID sends no tax_id_data to Stripe", async () => {
    await adminCreateBrandAction({ ...VALID_INPUT, taxId: "", taxIdType: "" });

    const [params] = vi.mocked(stripe.customers.create).mock.calls[0];
    expect(params).not.toHaveProperty("tax_id_data");
  });

  it("a Tax ID that Stripe rejects creates no user, organization or brand, and shows Stripe's message", async () => {
    vi.mocked(stripe.customers.create).mockRejectedValue({
      type: "StripeInvalidRequestError",
      code: "tax_id_invalid",
      message: "Invalid value for eu_vat.",
    });

    const result = await adminCreateBrandAction({
      ...VALID_INPUT,
      taxId: "NLbad",
    });

    expect(result).toEqual({
      serverError: "Stripe customer creation failed: Invalid value for eu_vat.",
    });
    expect(auth.api.createUser).not.toHaveBeenCalled();
    expect(auth.api.createOrganization).not.toHaveBeenCalled();
    expect(db.brand.create).not.toHaveBeenCalled();
  });

  it("a Stripe failure at brand create creates no brand without a Stripe customer", async () => {
    vi.mocked(stripe.customers.create).mockRejectedValue(
      new Error("Stripe is down"),
    );

    const result = await adminCreateBrandAction(VALID_INPUT);

    expect(result).toMatchObject({
      serverError: expect.stringContaining("Stripe customer creation failed"),
    });
    expect(auth.api.createUser).not.toHaveBeenCalled();
    expect(db.brand.create).not.toHaveBeenCalled();
  });

  it("creates the owner as a plain user, never an admin", async () => {
    await adminCreateBrandAction(VALID_INPUT);

    expect(auth.api.createUser).toHaveBeenCalledWith({
      body: {
        email: "owner@acme.test",
        name: "Owner Person",
        role: "user",
      },
      headers: expect.any(Headers),
    });
  });

  it("uses the plain slug when it is free", async () => {
    await adminCreateBrandAction(VALID_INPUT);

    expect(db.organization.findUnique).toHaveBeenCalledWith({
      where: { slug: "acme-studios" },
    });
    expect(auth.api.createOrganization).toHaveBeenCalledWith({
      body: { name: "Acme Studios", slug: "acme-studios", userId: "usr_1" },
    });
  });

  it("suffixes the slug until it is unique", async () => {
    vi.mocked(db.organization.findUnique)
      .mockResolvedValueOnce({ id: "org_a" } as never)
      .mockResolvedValueOnce({ id: "org_b" } as never)
      .mockResolvedValueOnce(null);

    await adminCreateBrandAction(VALID_INPUT);

    expect(auth.api.createOrganization).toHaveBeenCalledWith({
      body: {
        name: "Acme Studios",
        slug: "acme-studios-3",
        userId: "usr_1",
      },
    });
  });

  it("creates the Stripe customer from the billing email and address", async () => {
    await adminCreateBrandAction(VALID_INPUT);

    expect(stripe.customers.create).toHaveBeenCalledWith({
      email: "billing@acme.test",
      name: "Acme Studios",
      address: {
        line1: "1 Main St",
        line2: undefined,
        city: "Amsterdam",
        state: undefined,
        postal_code: "1011AB",
        country: "NL",
      },
      tax_exempt: "none",
      metadata: { currency: "EUR" },
    });
  });

  it("persists the Stripe customer id on the brand", async () => {
    await adminCreateBrandAction(VALID_INPUT);

    expect(db.brand.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId: "org_1",
        stripeCustomerId: "cus_1",
        currency: "EUR",
        paymentTerms: 30,
        billingEmail: "billing@acme.test",
        taxId: null,
        taxIdType: null,
        billingAddress: {
          line1: "1 Main St",
          line2: null,
          city: "Amsterdam",
          state: null,
          postalCode: "1011AB",
          country: "NL",
        },
      }),
    });
  });

  it("normalizes an empty taxIdType to null and keeps a provided taxId", async () => {
    await adminCreateBrandAction({
      ...VALID_INPUT,
      taxId: "NL123456789B01",
      taxIdType: "",
    });

    expect(db.brand.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        taxId: "NL123456789B01",
        taxIdType: null,
      }),
    });
  });

  it("saves internal notes on the organization when provided", async () => {
    await adminCreateBrandAction({
      ...VALID_INPUT,
      internalNotes: "  Prefers quarterly invoices  ",
    });

    expect(db.organization.update).toHaveBeenCalledWith({
      where: { id: "org_1" },
      data: { internalNotes: "Prefers quarterly invoices" },
    });
  });

  it("does not update the organization when no internal notes are given", async () => {
    await adminCreateBrandAction(VALID_INPUT);

    expect(db.organization.update).not.toHaveBeenCalled();
  });

  it("does not update the organization when internal notes are blank", async () => {
    await adminCreateBrandAction({ ...VALID_INPUT, internalNotes: "   " });

    expect(db.organization.update).not.toHaveBeenCalled();
  });

  it("maps a duplicate-user API error to a friendly message", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "User already exists" }),
    );

    const result = await adminCreateBrandAction(VALID_INPUT);

    expect(result).toEqual({
      serverError: "A user with this email already exists",
    });
    expect(auth.api.createOrganization).not.toHaveBeenCalled();
    expect(db.brand.create).not.toHaveBeenCalled();
  });

  it("surfaces any other API error message verbatim", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Password too weak" }),
    );

    const result = await adminCreateBrandAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Password too weak" });
  });

  it("falls back to a generic message for a non-API error", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new Error("socket hangup"),
    );

    const result = await adminCreateBrandAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Failed to create user" });
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ email: "owner@acme.test" }),
      "Failed to create user",
    );
  });

  it("errors when the auth API returns no user", async () => {
    resolve(auth.api.createUser, {});

    const result = await adminCreateBrandAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Failed to create user" });
    expect(auth.api.createOrganization).not.toHaveBeenCalled();
  });

  it("errors when organization creation returns nothing", async () => {
    resolve(auth.api.createOrganization, null);

    const result = await adminCreateBrandAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Failed to create organization" });
    expect(db.brand.create).not.toHaveBeenCalled();
  });

  it("rejects an invalid currency before any side effect", async () => {
    const result = await adminCreateBrandAction({
      ...VALID_INPUT,
      currency: "eur",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.createUser).not.toHaveBeenCalled();
  });

  it("rejects an invalid owner email before any side effect", async () => {
    const result = await adminCreateBrandAction({
      ...VALID_INPUT,
      ownerEmail: "not-an-email",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.createUser).not.toHaveBeenCalled();
  });

  it("rejects non-admin actors", async () => {
    setActor({ role: "user" });

    const result = await adminCreateBrandAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(auth.api.createUser).not.toHaveBeenCalled();
  });

  it("never logs the owner email or name outside a redacted field", async () => {
    await adminCreateBrandAction(VALID_INPUT);
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new Error("socket hangup"),
    );
    await adminCreateBrandAction(VALID_INPUT);

    const text = loggedText(logger);
    expect(text).not.toContain(VALID_INPUT.ownerEmail);
    expect(text).not.toContain(VALID_INPUT.ownerName);
  });

  it("normalizes empty line2 and state to null in DB and undefined in Stripe", async () => {
    await adminCreateBrandAction({
      ...VALID_INPUT,
      billingAddress: {
        ...VALID_INPUT.billingAddress,
        line2: "",
        state: "   ",
      },
    });

    expect(stripe.customers.create).toHaveBeenCalledWith(
      expect.objectContaining({
        address: expect.objectContaining({
          line2: undefined,
          state: undefined,
        }),
      }),
    );
    expect(db.brand.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        billingAddress: expect.objectContaining({
          line2: null,
          state: null,
        }),
      }),
    });
  });

  it("sends provided line2 and state to Stripe and saves them to DB", async () => {
    await adminCreateBrandAction({
      ...VALID_INPUT,
      billingAddress: {
        ...VALID_INPUT.billingAddress,
        line2: " Suite 5 ",
        state: " NH ",
      },
    });

    expect(stripe.customers.create).toHaveBeenCalledWith(
      expect.objectContaining({
        address: expect.objectContaining({
          line2: "Suite 5",
          state: "NH",
        }),
      }),
    );
    expect(db.brand.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        billingAddress: expect.objectContaining({
          line2: "Suite 5",
          state: "NH",
        }),
      }),
    });
  });

  it("logs the owner by user ID", async () => {
    await adminCreateBrandAction(VALID_INPUT);

    expect(logger.info).toHaveBeenCalledWith(
      "Creating brand Acme Studios for owner usr_1",
    );
  });
});
