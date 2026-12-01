import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/logger");
vi.mock("@/features/creators/webhooks", () => ({
  handleAccountUpdated: vi.fn(),
}));

import type { CreatorStripeAccount } from "@/features/creators/stripe-account";
import { handleAccountUpdated } from "@/features/creators/webhooks";
import { reject, resolve } from "@/test/helpers";
import { derivePayoutSetupState, loadPayoutSetupState } from "./payout-setup";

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

describe("loadPayoutSetupState", () => {
  const creator = {
    id: "crt_1",
    stripeAccountId: "acct_1",
    stripeVerified: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("skips Stripe for a verified creator", async () => {
    expect(
      await loadPayoutSetupState({ ...creator, stripeVerified: true }),
    ).toBe("verified");
    expect(handleAccountUpdated).not.toHaveBeenCalled();
  });

  it("skips Stripe when no account exists yet", async () => {
    expect(
      await loadPayoutSetupState({ ...creator, stripeAccountId: null }),
    ).toBe("not-connected");
    expect(handleAccountUpdated).not.toHaveBeenCalled();
  });

  it("reconciles the account and derives the state", async () => {
    resolve(handleAccountUpdated, account({ currentlyDue: ["document"] }));

    expect(await loadPayoutSetupState(creator)).toBe("action-needed");
    expect(handleAccountUpdated).toHaveBeenCalledWith("acct_1");
  });

  it("falls back to pending when Stripe fails", async () => {
    reject(handleAccountUpdated, new Error("stripe down"));

    expect(await loadPayoutSetupState(creator)).toBe("pending");
  });
});
