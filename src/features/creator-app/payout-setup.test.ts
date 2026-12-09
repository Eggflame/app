import { describe, expect, it } from "vitest";
import type { CreatorStripeAccount } from "@/features/creators/stripe-account";
import { derivePayoutSetupState } from "./payout-setup";

function account(
  overrides: Partial<CreatorStripeAccount> = {},
): CreatorStripeAccount {
  return {
    isDetailsSubmitted: true,
    isMerchantActive: false,
    isRecipientActive: false,
    currentlyDue: [],
    isVerified: false,
    ...overrides,
  };
}

describe("derivePayoutSetupState", () => {
  it.each([
    ["no account", undefined, "not-connected"],
    [
      "account with a blocking requirement",
      account({ isDetailsSubmitted: false, currentlyDue: ["id"] }),
      "action-needed",
    ],
    [
      "account blocked with no entry for the creator",
      account({ isDetailsSubmitted: false }),
      "action-needed",
    ],
    ["submitted, nothing due", account(), "pending"],
    [
      "submitted, something due",
      account({ currentlyDue: ["bank account"] }),
      "action-needed",
    ],
    ["verified", account({ isVerified: true }), "verified"],
  ] as const)("%s is %s", (_label, input, expected) => {
    expect(derivePayoutSetupState(input)).toBe(expected);
  });
});
