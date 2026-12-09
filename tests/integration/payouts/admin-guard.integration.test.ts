import { describe, expect, it } from "vitest";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions/admin-bulk-release-payouts";
import { adminLinkPayoutTransferAction } from "@/features/payouts/actions/admin-link-payout-transfer";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { type ActorOverrides, setActor } from "@/test/actor";
import { fake } from "../stripe";
import { payout, releasablePayout } from "./scenario";

const actions = {
  "release one payout": (payoutId: string) =>
    adminReleaseSinglePayoutAction({ payoutId }),
  "release payouts in bulk": (payoutId: string) =>
    adminBulkReleasePayoutsAction({ payoutIds: [payoutId] }),
  "link a transfer": (payoutId: string) =>
    adminLinkPayoutTransferAction({ payoutId, transferId: "tr_123" }),
};

const actors: Record<string, ActorOverrides> = {
  "a signed-in non-admin": { role: "user" },
  "a signed-out visitor": { signedIn: false },
};

describe("invariant: a non-admin cannot run an admin money action", () => {
  describe.each(Object.entries(actors))("as %s", (_name, actor) => {
    it.each(Object.entries(actions))("cannot %s", async (_action, run) => {
      const scenario = await releasablePayout();
      const before = await payout(scenario.payoutId);
      setActor(actor);

      const result = await run(scenario.payoutId);

      expect(result).toEqual({ serverError: "Unauthorized" });
      expect(fake.services.requests()).toEqual([]);
      expect(await payout(scenario.payoutId)).toEqual(before);
    });
  });

  it("lets a signed-in admin run them", async () => {
    const scenario = await releasablePayout();

    const result = await actions["release one payout"](scenario.payoutId);

    expect(result?.data?.amount).toBe(50_000);
  });
});
