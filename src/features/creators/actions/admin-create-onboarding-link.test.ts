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

vi.mock("@/config/app", () => ({
  requireAppUrl: () => "https://app.eggflame.test",
}));

import { adminCreateOnboardingLinkAction } from "@/features/creators/actions/admin-create-onboarding-link";
import { verifyOnboardingToken } from "@/lib/onboarding-token";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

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
    resolve(db.creator.findUnique, {
      id: "crt_1",
      stripeAccountId: "acct_1",
    });
  });

  it("rejects an unknown creator", async () => {
    resolve(db.creator.findUnique, null);

    const result = await adminCreateOnboardingLinkAction({
      creatorId: "crt_missing",
    });

    expect(result).toEqual({ serverError: "Creator not found" });
  });

  it("rejects a creator without a Stripe account", async () => {
    resolve(db.creator.findUnique, {
      id: "crt_1",
      stripeAccountId: null,
    });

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
