import { describe, expect, it } from "vitest";
import { loadPayoutSetupState } from "@/features/creator-app/payout-setup";
import { seedCreator } from "../../helpers/seed";
import { account, creator, creatorWithAccount } from "../creators/scenario";
import { captureLogs } from "../logs";
import { fake } from "../stripe";

const GET_ACCOUNT = "GET /v2/core/accounts/:id";

describe("loadPayoutSetupState", () => {
  it("is verified without asking Stripe for a verified creator", async () => {
    const seeded = await creatorWithAccount({ verified: false });
    const row = { ...(await creator(seeded.creatorId)), stripeVerified: true };

    expect(await loadPayoutSetupState(row)).toBe("verified");
    expect(fake.services.requests()).toHaveLength(0);
  });

  it("is not connected without asking Stripe when no account exists yet", async () => {
    const seeded = await seedCreator({ stripeAccountId: null });

    expect(await loadPayoutSetupState(await creator(seeded.creatorId))).toBe(
      "not-connected",
    );
    expect(fake.services.requests()).toHaveLength(0);
  });

  it("reconciles the account onto the creator and derives the state from it", async () => {
    const seeded = await creatorWithAccount({ verified: false, country: "gb" });

    expect(await loadPayoutSetupState(await creator(seeded.creatorId))).toBe(
      "action-needed",
    );
    expect(fake.services.lastRequest(GET_ACCOUNT)?.path).toContain(
      seeded.stripeAccountId,
    );
    expect(await creator(seeded.creatorId)).toMatchObject({
      taxCountry: "GB",
      currency: "GBP",
    });
  });

  it("is pending once the details are in and nothing is due", async () => {
    const seeded = await creatorWithAccount({ verified: false });
    Object.assign(account(seeded.stripeAccountId), {
      requirementEntries: [],
      minimumDeadlineStatus: null,
    });

    expect(await loadPayoutSetupState(await creator(seeded.creatorId))).toBe(
      "pending",
    );
  });

  it("marks the creator verified when Stripe now reports the account verified", async () => {
    const seeded = await creatorWithAccount({ verified: true });

    expect(await loadPayoutSetupState(await creator(seeded.creatorId))).toBe(
      "verified",
    );
    expect((await creator(seeded.creatorId)).stripeVerified).toBe(true);
  });

  it("falls back to pending and logs when Stripe fails", async () => {
    const seeded = await creatorWithAccount({ verified: false });
    const logs = captureLogs();
    fake.services.failNext(GET_ACCOUNT, { status: 500 });

    expect(await loadPayoutSetupState(await creator(seeded.creatorId))).toBe(
      "pending",
    );
    expect(logs()).toContain(
      "Failed to reconcile Stripe account on creator home",
    );
    expect((await creator(seeded.creatorId)).stripeVerified).toBe(false);
  });
});
