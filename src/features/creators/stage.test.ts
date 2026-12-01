import { describe, expect, it } from "vitest";
import { deriveCreatorStage } from "./stage";

describe("deriveCreatorStage", () => {
  it.each([
    [false, false, false, "invited"],
    [false, false, true, "invited"],
    [false, true, false, "invited"],
    [false, true, true, "invited"],
    [true, false, false, "onboarding"],
    [true, false, true, "onboarding"],
    [true, true, false, "stripe_pending"],
    [true, true, true, "verified"],
  ] as const)(
    "password=%s account=%s verified=%s resolves to %s",
    (hasPassword, hasStripeAccount, stripeVerified, expected) => {
      expect(
        deriveCreatorStage({ hasPassword, hasStripeAccount, stripeVerified }),
      ).toBe(expected);
    },
  );
});
