import { APIError } from "better-auth/api";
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
    organization: { findUnique: vi.fn() },
    brand: { create: vi.fn() },
  },
}));

vi.mock("@/lib/stripe", () => ({
  stripe: { customers: { create: vi.fn() } },
}));

vi.mock("@/lib/auth", () => ({
  auth: { api: { createUser: vi.fn(), createOrganization: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { adminCreateBrandAction } from "@/features/brands/actions/admin-create-brand";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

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
    vi.mocked(db.organization.findUnique).mockResolvedValue(null);
    vi.mocked(auth.api.createUser).mockResolvedValue({
      user: { id: "usr_1", email: "owner@acme.test" },
    } as never);
    vi.mocked(auth.api.createOrganization).mockResolvedValue({
      id: "org_1",
      slug: "acme-studios",
    } as never);
    vi.mocked(stripe.customers.create).mockResolvedValue({
      id: "cus_1",
    } as never);
    vi.mocked(db.brand.create).mockResolvedValue({ id: "brd_1" } as never);
  });

  it("creates the user, organization, Stripe customer and brand in order", async () => {
    const result = await adminCreateBrandAction(VALID_INPUT);

    expect(result).toEqual({ data: { success: true, orgId: "org_1" } });
    const userOrder = vi.mocked(auth.api.createUser).mock
      .invocationCallOrder[0];
    const orgOrder = vi.mocked(auth.api.createOrganization).mock
      .invocationCallOrder[0];
    const stripeOrder = vi.mocked(stripe.customers.create).mock
      .invocationCallOrder[0];
    const brandOrder = vi.mocked(db.brand.create).mock.invocationCallOrder[0];
    expect(userOrder).toBeLessThan(orgOrder);
    expect(orgOrder).toBeLessThan(stripeOrder);
    expect(stripeOrder).toBeLessThan(brandOrder);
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

  it("still creates the brand with a null Stripe customer when Stripe fails", async () => {
    vi.mocked(stripe.customers.create).mockRejectedValue(
      new Error("Stripe is down"),
    );

    const result = await adminCreateBrandAction(VALID_INPUT);

    expect(result).toEqual({ data: { success: true, orgId: "org_1" } });
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: "org_1" }),
      "Failed to create Stripe customer for brand",
    );
    expect(db.brand.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ stripeCustomerId: null }),
    });
  });

  it("maps a duplicate-user API error to a friendly message", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "User already exists" }),
    );

    const result = await adminCreateBrandAction(VALID_INPUT);

    expect(result).toEqual({
      serverError: 'A user with email "owner@acme.test" already exists',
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
      expect.objectContaining({ ownerEmail: "owner@acme.test" }),
      "Failed to create user",
    );
  });

  it("errors when the auth API returns no user", async () => {
    vi.mocked(auth.api.createUser).mockResolvedValue({} as never);

    const result = await adminCreateBrandAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Failed to create user" });
    expect(auth.api.createOrganization).not.toHaveBeenCalled();
  });

  it("errors when organization creation returns nothing", async () => {
    vi.mocked(auth.api.createOrganization).mockResolvedValue(null as never);

    const result = await adminCreateBrandAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Failed to create organization" });
    expect(stripe.customers.create).not.toHaveBeenCalled();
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
});
