import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/logger");
vi.mock("@/lib/auth", () => ({
  auth: { api: { createUser: vi.fn(), createOrganization: vi.fn() } },
}));
vi.mock("@/features/admins/db", () => ({
  getOrganizationBySlug: vi.fn(async () => null),
  updateOrganization: vi.fn(),
}));
vi.mock("@/features/brands/db", () => ({ createBrand: vi.fn() }));
vi.mock("@/features/brands/stripe", () => ({
  createStripeCustomer: vi.fn(async () => ({ id: "cus_1" })),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

import { adminCreateBrandAction } from "@/features/brands/actions/admin-create-brand";
import { createBrand } from "@/features/brands/db";
import { auth } from "@/lib/auth";
import { resolve } from "@/test/helpers";

const INPUT = {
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

describe("adminCreateBrandAction when Better Auth fails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(auth.api.createUser, { user: { id: "usr_1" } });
    resolve(auth.api.createOrganization, { id: "org_1" });
  });

  it("surfaces another createUser refusal verbatim", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Password too weak" }),
    );

    expect(await adminCreateBrandAction(INPUT)).toEqual({
      serverError: "Password too weak",
    });
  });

  it("reports a duplicate that Better Auth calls duplicate", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "duplicate key on email" }),
    );

    expect(await adminCreateBrandAction(INPUT)).toEqual({
      serverError: "A user with this email already exists",
    });
  });

  it("masks an unknown createUser failure", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new Error("socket hangup"),
    );

    expect(await adminCreateBrandAction(INPUT)).toEqual({
      serverError: "Failed to create user",
    });
  });

  it("fails when createUser returns no user", async () => {
    resolve(auth.api.createUser, {});

    expect(await adminCreateBrandAction(INPUT)).toEqual({
      serverError: "Failed to create user",
    });
    expect(auth.api.createOrganization).not.toHaveBeenCalled();
  });

  it("fails when createOrganization returns nothing", async () => {
    resolve(auth.api.createOrganization, null);

    expect(await adminCreateBrandAction(INPUT)).toEqual({
      serverError: "Failed to create organization",
    });
    expect(createBrand).not.toHaveBeenCalled();
  });
});
