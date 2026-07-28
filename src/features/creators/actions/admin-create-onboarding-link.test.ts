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

vi.mock("@/config/app", () => ({
  requireAppUrl: () => "https://app.eggflame.test",
}));

import { adminCreateOnboardingLinkAction } from "@/features/creators/actions/admin-create-onboarding-link";
import { verifyOnboardingToken } from "@/lib/onboarding-token";
import { db } from "@/lib/prisma";

const PREFIX = "https://app.eggflame.test/stripe/onboarding/";

describe("adminCreateOnboardingLinkAction", () => {
  beforeAll(() => {
    vi.stubEnv("BETTER_AUTH_SECRET", "test-onboarding-secret");
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.creator.findUnique).mockResolvedValue({
      id: "crt_1",
      stripeAccountId: "acct_1",
    } as never);
  });

  it("rejects an unknown creator", async () => {
    vi.mocked(db.creator.findUnique).mockResolvedValue(null);

    const result = await adminCreateOnboardingLinkAction({
      creatorId: "crt_missing",
    });

    expect(result).toEqual({ serverError: "Creator not found" });
  });

  it("rejects a creator without a Stripe account", async () => {
    vi.mocked(db.creator.findUnique).mockResolvedValue({
      id: "crt_1",
      stripeAccountId: null,
    } as never);

    const result = await adminCreateOnboardingLinkAction({
      creatorId: "crt_1",
    });

    expect(result).toEqual({ serverError: "No Stripe account found" });
  });

  it("returns an app-hosted onboarding url", async () => {
    const result = await adminCreateOnboardingLinkAction({
      creatorId: "crt_1",
    });

    expect(db.creator.findUnique).toHaveBeenCalledWith({
      where: { id: "crt_1" },
    });
    expect(result).toMatchObject({
      data: { url: expect.stringContaining(PREFIX) },
    });
  });

  it("mints a token that verifies back to the creator id", async () => {
    const result = await adminCreateOnboardingLinkAction({
      creatorId: "crt_1",
    });

    const url = (result as { data: { url: string } }).data.url;
    const token = url.slice(PREFIX.length);

    expect(verifyOnboardingToken(token)).toEqual({
      ok: true,
      creatorId: "crt_1",
    });
  });

  it("mints a token that is still valid 29 days out but not 31", async () => {
    const result = await adminCreateOnboardingLinkAction({
      creatorId: "crt_1",
    });

    const url = (result as { data: { url: string } }).data.url;
    const token = url.slice(PREFIX.length);
    const day = 24 * 60 * 60 * 1000;

    expect(
      verifyOnboardingToken(token, { now: Date.now() + 29 * day }),
    ).toMatchObject({ ok: true });
    expect(
      verifyOnboardingToken(token, { now: Date.now() + 31 * day }),
    ).toEqual({ ok: false, reason: "expired" });
  });

  it("rejects a non-string creator id at the schema boundary", async () => {
    const result = await adminCreateOnboardingLinkAction({
      creatorId: 42 as never,
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });
});
