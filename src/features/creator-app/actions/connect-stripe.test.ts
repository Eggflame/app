import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");
vi.mock("@/config/app", () => ({
  requireAppUrl: () => "https://app.eggflame.test",
}));
vi.mock("@/features/creators/stripe", () => ({
  createStripeAccount: vi.fn(),
  createStripeAccountOnboardingLink: vi.fn(),
}));

import { connectStripeAction } from "@/features/creator-app/actions/connect-stripe";
import {
  createStripeAccount,
  createStripeAccountOnboardingLink,
} from "@/features/creators/stripe";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { reject, resolve } from "@/test/helpers";

const organization = { id: "org_creator", name: "Sam Streams" };

let creator: {
  id: string;
  stripeAccountId: string | null;
  taxCountry: string | null;
};

describe("connectStripeAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setActor({
      role: "user",
      user: { id: "usr_sam", email: "sam@example.com" },
      session: { activeOrganizationId: organization.id },
      platform: null,
    });
    creator = { id: "crt_1", stripeAccountId: null, taxCountry: "NL" };
    vi.mocked(db.creator.findFirst).mockImplementation((async () => ({
      ...creator,
      organization,
    })) as never);
    vi.mocked(db.creator.update).mockImplementation((async (args: {
      data: Partial<typeof creator>;
    }) => {
      creator = { ...creator, ...args.data };
      return creator;
    }) as never);
    resolve(createStripeAccount, { id: "acct_new" });
    resolve(createStripeAccountOnboardingLink, {
      url: "https://connect.stripe.test/setup/acct_new",
    });
  });

  it("creates the account once and mints a link back to the creator home", async () => {
    const result = await connectStripeAction();

    expect(createStripeAccount).toHaveBeenCalledWith({
      country: "NL",
      email: "sam@example.com",
      organizationId: "org_creator",
      organizationName: "Sam Streams",
    });
    expect(db.creator.update).toHaveBeenCalledWith({
      where: { id: "crt_1" },
      data: { stripeAccountId: "acct_new" },
    });
    expect(createStripeAccountOnboardingLink).toHaveBeenCalledWith({
      stripeAccountId: "acct_new",
      returnUrl: "https://app.eggflame.test/creator",
      refreshUrl: "https://app.eggflame.test/creator",
    });
    expect(result).toEqual({
      data: { url: "https://connect.stripe.test/setup/acct_new" },
    });
  });

  it("only mints a new link on a repeat call", async () => {
    await connectStripeAction();
    vi.clearAllMocks();

    const result = await connectStripeAction();

    expect(createStripeAccount).not.toHaveBeenCalled();
    expect(db.creator.update).not.toHaveBeenCalled();
    expect(createStripeAccountOnboardingLink).toHaveBeenCalledWith(
      expect.objectContaining({ stripeAccountId: "acct_new" }),
    );
    expect(result).toHaveProperty("data.url");
  });

  it("errors without touching Stripe when the creator has no country", async () => {
    creator.taxCountry = null;

    const result = await connectStripeAction();

    expect(result).toEqual({
      serverError: "Your country is missing. Ask the Eggflame team to add it.",
    });
    expect(createStripeAccount).not.toHaveBeenCalled();
    expect(createStripeAccountOnboardingLink).not.toHaveBeenCalled();
  });

  it("keeps the stored account when minting the link fails", async () => {
    reject(createStripeAccountOnboardingLink, new Error("stripe down"));

    const result = await connectStripeAction();

    expect(result).toEqual({
      serverError: "Could not reach Stripe. Please try again.",
    });
    expect(creator.stripeAccountId).toBe("acct_new");
  });

  it("rejects admins", async () => {
    setActor({ role: "admin" });

    const result = await connectStripeAction();

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(createStripeAccount).not.toHaveBeenCalled();
  });

  it("rejects users whose organization owns no creator", async () => {
    vi.mocked(db.creator.findFirst).mockResolvedValue(null);

    const result = await connectStripeAction();

    expect(result).toEqual({ serverError: "Unauthorized" });
  });

  it("scopes the creator lookup to the acting member and active organization", async () => {
    await connectStripeAction();

    expect(db.creator.findFirst).toHaveBeenCalledWith({
      where: {
        organization: { members: { some: { userId: "usr_sam" } } },
        organizationId: "org_creator",
      },
      include: { organization: true },
    });
  });
});
