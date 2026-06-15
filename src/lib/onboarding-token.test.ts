import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signOnboardingToken, verifyOnboardingToken } from "./onboarding-token";

const ORIGINAL_SECRET = process.env.BETTER_AUTH_SECRET;

beforeAll(() => {
  process.env.BETTER_AUTH_SECRET = "test-secret-for-onboarding-token";
});

afterAll(() => {
  process.env.BETTER_AUTH_SECRET = ORIGINAL_SECRET;
});

describe("onboarding-token", () => {
  it("round-trips: a freshly signed token verifies and yields the original creatorId", () => {
    const token = signOnboardingToken("creator_123");
    const result = verifyOnboardingToken(token);
    expect(result).toEqual({ ok: true, creatorId: "creator_123" });
  });

  it("rejects a token with a mutated payload as invalid", () => {
    const token = signOnboardingToken("creator_123");
    const [payload, sig] = token.split(".");
    // Flip the payload but keep the original signature.
    const forged = `${payload}x.${sig}`;
    expect(verifyOnboardingToken(forged)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("rejects a token with a mutated signature as invalid", () => {
    const token = signOnboardingToken("creator_123");
    const [payload, sig] = token.split(".");
    const forged = `${payload}.${sig.slice(0, -2)}AA`;
    expect(verifyOnboardingToken(forged)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("rejects a token signed with a different secret as invalid", () => {
    const token = signOnboardingToken("creator_123");
    process.env.BETTER_AUTH_SECRET = "a-completely-different-secret";
    try {
      expect(verifyOnboardingToken(token)).toEqual({
        ok: false,
        reason: "invalid",
      });
    } finally {
      process.env.BETTER_AUTH_SECRET = "test-secret-for-onboarding-token";
    }
  });

  it("rejects a token past its expiry as expired", () => {
    const now = 1_000_000_000_000;
    const token = signOnboardingToken("creator_123", { ttlMs: 1000, now });
    const result = verifyOnboardingToken(token, { now: now + 2000 });
    expect(result).toEqual({ ok: false, reason: "expired" });
  });

  it("accepts a token that has not yet expired", () => {
    const now = 1_000_000_000_000;
    const token = signOnboardingToken("creator_123", { ttlMs: 1000, now });
    const result = verifyOnboardingToken(token, { now: now + 500 });
    expect(result).toEqual({ ok: true, creatorId: "creator_123" });
  });

  it("defaults to a ~30 day lifetime", () => {
    const now = 1_000_000_000_000;
    const thirtyDays = 30 * 24 * 60 * 60 * 1000;
    const token = signOnboardingToken("creator_123", { now });
    // Just before 30 days: still valid. Just after: expired.
    expect(
      verifyOnboardingToken(token, { now: now + thirtyDays - 1000 }),
    ).toEqual({ ok: true, creatorId: "creator_123" });
    expect(
      verifyOnboardingToken(token, { now: now + thirtyDays + 1000 }),
    ).toEqual({ ok: false, reason: "expired" });
  });

  it("rejects malformed / non-token input as invalid", () => {
    for (const bad of [
      "",
      "not-a-token",
      "only-one-part",
      "too.many.parts.here",
      ".",
      "..",
    ]) {
      expect(verifyOnboardingToken(bad)).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
  });

  it("rejects a token whose payload is valid base64url but not the expected shape", () => {
    // base64url of `{"foo":"bar"}` — verifies signature would fail anyway,
    // but a structurally wrong payload must never throw.
    const token = signOnboardingToken("creator_123");
    const [, sig] = token.split(".");
    const junkPayload = Buffer.from(JSON.stringify({ foo: "bar" })).toString(
      "base64url",
    );
    expect(verifyOnboardingToken(`${junkPayload}.${sig}`)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });
});
