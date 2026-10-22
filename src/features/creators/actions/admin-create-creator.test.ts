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

import { adminCreateCreatorAction } from "@/features/creators/actions/admin-create-creator";
import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

const VALID_INPUT = {
  name: "Nova Films",
  ownerEmail: "nova@creator.test",
  ownerName: "Nova Owner",
  country: "NL" as const,
  channels: [
    {
      platform: "youtube" as const,
      handle: "@novafilms",
      followerCount: 1200,
    },
  ],
};

describe("adminCreateCreatorAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.organization.findUnique, null);
    resolve(auth.api.createUser, {
      user: { id: "usr_1", email: "nova@creator.test" },
    });
    resolve(auth.api.createOrganization, {
      id: "org_1",
      slug: "nova-films",
    });
    resolve(stripe.v2.core.accounts.create, {
      id: "acct_1",
    });
    resolve(db.creator.create, { id: "crt_1" });
  });

  it("creates user, organization, Stripe account and creator in order", async () => {
    await adminCreateCreatorAction(VALID_INPUT);

    expect(redirect).toHaveBeenCalledWith("/admin/creators/org_1");
    const userOrder = vi.mocked(auth.api.createUser).mock
      .invocationCallOrder[0];
    const orgOrder = vi.mocked(auth.api.createOrganization).mock
      .invocationCallOrder[0];
    const stripeOrder = vi.mocked(stripe.v2.core.accounts.create).mock
      .invocationCallOrder[0];
    const creatorOrder = vi.mocked(db.creator.create).mock
      .invocationCallOrder[0];
    expect(userOrder).toBeLessThan(orgOrder);
    expect(orgOrder).toBeLessThan(stripeOrder);
    expect(stripeOrder).toBeLessThan(creatorOrder);
  });

  it("creates the owner as a plain user", async () => {
    await adminCreateCreatorAction(VALID_INPUT);

    expect(auth.api.createUser).toHaveBeenCalledWith({
      body: {
        email: "nova@creator.test",
        name: "Nova Owner",
        role: "user",
      },
      headers: expect.any(Headers),
    });
  });

  it("suffixes the slug until it is unique", async () => {
    vi.mocked(db.organization.findUnique).mockResolvedValueOnce({
      id: "org_a",
    } as never);

    await adminCreateCreatorAction(VALID_INPUT);

    expect(auth.api.createOrganization).toHaveBeenCalledWith({
      body: { name: "Nova Films", slug: "nova-films-2", userId: "usr_1" },
    });
  });

  it("creates the Stripe account with a lowercased country and org metadata", async () => {
    await adminCreateCreatorAction(VALID_INPUT);

    expect(stripe.v2.core.accounts.create).toHaveBeenCalledWith(
      expect.objectContaining({
        contact_email: "nova@creator.test",
        display_name: "Nova Films",
        dashboard: "express",
        identity: { country: "nl" },
        metadata: { organizationId: "org_1" },
      }),
    );
  });

  it("nests channels onto the creator row with derived urls", async () => {
    await adminCreateCreatorAction(VALID_INPUT);

    expect(db.creator.create).toHaveBeenCalledWith({
      data: {
        organizationId: "org_1",
        stripeAccountId: "acct_1",
        taxCountry: "NL",
        channels: {
          create: [
            {
              platform: "youtube",
              handle: "@novafilms",
              url: "https://youtube.com/@novafilms",
              followerCount: 1200,
            },
          ],
        },
      },
    });
  });

  it("falls back to the submitted url for the other platform and nulls a missing follower count", async () => {
    await adminCreateCreatorAction({
      ...VALID_INPUT,
      channels: [
        {
          platform: "other",
          handle: "novafilms",
          url: "https://novafilms.example.com",
        },
      ],
    });

    expect(db.creator.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        channels: {
          create: [
            {
              platform: "other",
              handle: "novafilms",
              url: "https://novafilms.example.com",
              followerCount: null,
            },
          ],
        },
      }),
    });
  });

  it("stores a null url for the other platform with no submitted url", async () => {
    await adminCreateCreatorAction({
      ...VALID_INPUT,
      channels: [{ platform: "other", handle: "novafilms", url: "" }],
    });

    expect(db.creator.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        channels: {
          create: [expect.objectContaining({ url: null })],
        },
      }),
    });
  });

  it("saves internal notes on the organization when provided", async () => {
    await adminCreateCreatorAction({
      ...VALID_INPUT,
      internalNotes: "  Slow to respond to emails  ",
    });

    expect(db.organization.update).toHaveBeenCalledWith({
      where: { id: "org_1" },
      data: { internalNotes: "Slow to respond to emails" },
    });
  });

  it("does not update the organization when no internal notes are given", async () => {
    await adminCreateCreatorAction(VALID_INPUT);

    expect(db.organization.update).not.toHaveBeenCalled();
  });

  it("does not update the organization when internal notes are blank", async () => {
    await adminCreateCreatorAction({ ...VALID_INPUT, internalNotes: "   " });

    expect(db.organization.update).not.toHaveBeenCalled();
  });

  it("maps a duplicate-user API error to a friendly message", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "User already exists" }),
    );

    const result = await adminCreateCreatorAction(VALID_INPUT);

    expect(result).toEqual({
      serverError: 'A user with email "nova@creator.test" already exists.',
    });
    expect(auth.api.createOrganization).not.toHaveBeenCalled();
  });

  it("hides an unrelated API error message behind a support reference", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Password too weak" }),
    );

    const result = await adminCreateCreatorAction(VALID_INPUT);

    expect(result).toMatchObject({
      serverError: expect.stringContaining("User creation failed"),
    });
    expect(result).not.toMatchObject({
      serverError: expect.stringContaining("Password too weak"),
    });
  });

  it("fails the user step when the auth API returns no user", async () => {
    resolve(auth.api.createUser, {});

    const result = await adminCreateCreatorAction(VALID_INPUT);

    expect(result).toMatchObject({
      serverError: expect.stringContaining("User creation failed"),
    });
    expect(auth.api.createOrganization).not.toHaveBeenCalled();
  });

  it("fails the organization step when creation throws", async () => {
    vi.mocked(auth.api.createOrganization).mockRejectedValue(
      new Error("slug taken"),
    );

    const result = await adminCreateCreatorAction(VALID_INPUT);

    expect(result).toMatchObject({
      serverError: expect.stringContaining("Organization creation failed"),
    });
    expect(stripe.v2.core.accounts.create).not.toHaveBeenCalled();
  });

  it("fails the organization step when creation returns nothing", async () => {
    resolve(auth.api.createOrganization, null);

    const result = await adminCreateCreatorAction(VALID_INPUT);

    expect(result).toMatchObject({
      serverError: expect.stringContaining("Organization creation failed"),
    });
    expect(stripe.v2.core.accounts.create).not.toHaveBeenCalled();
  });

  it("maps an unsupported-country Stripe error to admin-actionable copy", async () => {
    vi.mocked(stripe.v2.core.accounts.create).mockRejectedValue({
      type: "StripeInvalidRequestError",
      code: "country_unsupported",
      requestId: "req_1",
    });

    const result = await adminCreateCreatorAction(VALID_INPUT);

    expect(result).toEqual({
      serverError:
        "Stripe account setup failed: Stripe does not support the selected country for connected accounts.",
    });
    expect(db.creator.create).not.toHaveBeenCalled();
  });

  it("fails the creator record step when the database write throws", async () => {
    vi.mocked(db.creator.create).mockRejectedValue(new Error("write conflict"));

    const result = await adminCreateCreatorAction(VALID_INPUT);

    expect(result).toMatchObject({
      serverError: expect.stringContaining("Creator record creation failed"),
    });
  });

  it("requires at least one channel", async () => {
    const result = await adminCreateCreatorAction({
      ...VALID_INPUT,
      channels: [],
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.createUser).not.toHaveBeenCalled();
  });

  it("rejects a country Stripe Connect does not support", async () => {
    const result = await adminCreateCreatorAction({
      ...VALID_INPUT,
      country: "ZZ" as never,
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.createUser).not.toHaveBeenCalled();
  });
});
