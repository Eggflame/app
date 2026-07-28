import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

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
  db: { creator: { findUnique: vi.fn() } },
}));

vi.mock("@/lib/stripe", () => ({
  stripe: { v2: { core: { accountLinks: { create: vi.fn() } } } },
}));

vi.mock("@/config/app", () => ({
  requireAppUrl: () => "https://app.eggflame.test",
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { createOnboardingLinkAction } from "@/features/creators/actions/create-onboarding-link";
import { logger } from "@/lib/logger";
import { signOnboardingToken } from "@/lib/onboarding-token";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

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
    vi.mocked(db.creator.findUnique).mockResolvedValue({
      stripeAccountId: "acct_1",
      stripeVerified: false,
      organization: { name: "Nova Films" },
    } as never);
    vi.mocked(stripe.v2.core.accountLinks.create).mockResolvedValue({
      url: "https://connect.stripe.com/setup/e/acct_1/abc",
    } as never);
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
    vi.mocked(db.creator.findUnique).mockResolvedValue(null);
    const token = signOnboardingToken("crt_gone");

    const result = await createOnboardingLinkAction({ token });

    expect(result).toEqual({ serverError: INVALID_MESSAGE });
    expect(db.creator.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "crt_gone" } }),
    );
    expect(stripe.v2.core.accountLinks.create).not.toHaveBeenCalled();
  });

  it("rejects a creator without a Stripe account", async () => {
    vi.mocked(db.creator.findUnique).mockResolvedValue({
      stripeAccountId: null,
      stripeVerified: false,
      organization: { name: "Nova Films" },
    } as never);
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
          return_url: `https://app.eggflame.test/stripe/onboarding/${token}`,
          refresh_url: `https://app.eggflame.test/stripe/onboarding/${token}`,
        },
      },
    });
  });

  it("points the refresh url back at the same tokenized page", async () => {
    const token = signOnboardingToken("crt_refresh");

    await createOnboardingLinkAction({ token });

    const params = vi.mocked(stripe.v2.core.accountLinks.create).mock
      .calls[0][0] as {
      use_case: {
        account_onboarding: { return_url: string; refresh_url: string };
      };
    };
    expect(params.use_case.account_onboarding.refresh_url).toBe(
      params.use_case.account_onboarding.return_url,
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
