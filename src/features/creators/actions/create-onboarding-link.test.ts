import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");

vi.mock("@/config/app", () => ({
  requireAppUrl: () => "https://app.eggflame.test",
}));

vi.mock("@/lib/logger");

import { createOnboardingLinkAction } from "@/features/creators/actions/create-onboarding-link";
import { logger } from "@/lib/logger";
import { signOnboardingToken } from "@/lib/onboarding-token";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

const INVALID_MESSAGE = "This onboarding link is no longer valid.";

describe("createOnboardingLinkAction", () => {
  beforeAll(() => {
    vi.stubEnv("BETTER_AUTH_SECRET", "test-onboarding-secret");
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.creator.findUnique, {
      stripeAccountId: "acct_1",
      stripeVerified: false,
      organization: { name: "Nova Films" },
    });
    resolve(stripe.v2.core.accountLinks.create, {
      url: "https://connect.stripe.com/setup/e/acct_1/abc",
    });
  });

  it("rejects a malformed token before touching the database", async () => {
    const result = await createOnboardingLinkAction({ token: "not-a-token" });

    expect(result).toEqual({ serverError: INVALID_MESSAGE });
    expect(db.creator.findUnique).not.toHaveBeenCalled();
    expect(stripe.v2.core.accountLinks.create).not.toHaveBeenCalled();
  });

  it("rejects a token whose signature does not match", async () => {
    const token = signOnboardingToken("crt_sig");
    const [payload] = token.split(".");
    const forged = `${payload}.${"A".repeat(43)}`;

    const result = await createOnboardingLinkAction({ token: forged });

    expect(result).toEqual({ serverError: INVALID_MESSAGE });
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });

  it("rejects a token signed with a different secret", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "some-other-secret");
    const token = signOnboardingToken("crt_othersecret");
    vi.stubEnv("BETTER_AUTH_SECRET", "test-onboarding-secret");

    const result = await createOnboardingLinkAction({ token });

    expect(result).toEqual({ serverError: INVALID_MESSAGE });
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an expired token", async () => {
    const token = signOnboardingToken("crt_expired", { ttlMs: -1000 });

    const result = await createOnboardingLinkAction({ token });

    expect(result).toEqual({ serverError: INVALID_MESSAGE });
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });

  it("rejects a token for a creator that no longer exists", async () => {
    resolve(db.creator.findUnique, null);
    const token = signOnboardingToken("crt_gone");

    const result = await createOnboardingLinkAction({ token });

    expect(result).toEqual({ serverError: INVALID_MESSAGE });
    expect(db.creator.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "crt_gone" } }),
    );
    expect(stripe.v2.core.accountLinks.create).not.toHaveBeenCalled();
  });

  it("rejects a creator without a Stripe account", async () => {
    resolve(db.creator.findUnique, {
      stripeAccountId: null,
      stripeVerified: false,
      organization: { name: "Nova Films" },
    });
    const token = signOnboardingToken("crt_nostripe");

    const result = await createOnboardingLinkAction({ token });

    expect(result).toEqual({ serverError: INVALID_MESSAGE });
    expect(stripe.v2.core.accountLinks.create).not.toHaveBeenCalled();
  });

  it("mints a fresh Stripe account link and returns its url", async () => {
    const token = signOnboardingToken("crt_ok");

    const result = await createOnboardingLinkAction({ token });

    expect(result).toEqual({
      data: { url: "https://connect.stripe.com/setup/e/acct_1/abc" },
    });
    expect(stripe.v2.core.accountLinks.create).toHaveBeenCalledWith({
      account: "acct_1",
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          configurations: ["merchant", "recipient"],
          return_url: "https://app.eggflame.test/stripe/return",
          refresh_url: `https://app.eggflame.test/stripe/onboarding/${token}`,
        },
      },
    });
  });

  it("sends the return url to the static return page and the refresh url back to the tokenized page", async () => {
    const token = signOnboardingToken("crt_refresh");

    await createOnboardingLinkAction({ token });

    const params = vi.mocked(stripe.v2.core.accountLinks.create).mock
      .calls[0][0] as {
      use_case: {
        account_onboarding: { return_url: string; refresh_url: string };
      };
    };
    expect(params.use_case.account_onboarding.return_url).toBe(
      "https://app.eggflame.test/stripe/return",
    );
    expect(params.use_case.account_onboarding.refresh_url).toBe(
      `https://app.eggflame.test/stripe/onboarding/${token}`,
    );
  });

  it("converts a Stripe failure into a generic retry message", async () => {
    vi.mocked(stripe.v2.core.accountLinks.create).mockRejectedValue(
      new Error("Stripe unavailable"),
    );
    const token = signOnboardingToken("crt_stripefail");

    const result = await createOnboardingLinkAction({ token });

    expect(result).toEqual({
      serverError: "Failed to start onboarding. Please try again.",
    });
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ creatorId: "crt_stripefail" }),
      "Failed to mint Stripe onboarding link (public)",
    );
  });

  it("allows five mints per creator per window and denies the sixth", async () => {
    const token = signOnboardingToken("crt_ratelimited");

    for (let i = 0; i < 5; i += 1) {
      const allowed = await createOnboardingLinkAction({ token });
      expect(allowed).toHaveProperty("data");
    }

    const denied = await createOnboardingLinkAction({ token });

    expect(denied).toEqual({
      serverError: "Too many requests. Please try again in a moment.",
    });
    expect(stripe.v2.core.accountLinks.create).toHaveBeenCalledTimes(5);
    expect(db.creator.findUnique).toHaveBeenCalledTimes(5);
  });

  it("keys the rate limit per creator, not globally", async () => {
    const busy = signOnboardingToken("crt_busy");
    const quiet = signOnboardingToken("crt_quiet");

    for (let i = 0; i < 6; i += 1) {
      await createOnboardingLinkAction({ token: busy });
    }
    const result = await createOnboardingLinkAction({ token: quiet });

    expect(result).toHaveProperty("data");
  });

  it("rejects a non-string token at the schema boundary", async () => {
    const result = await createOnboardingLinkAction({ token: 123 as never });

    expect(result).toHaveProperty("validationErrors");
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });
});
