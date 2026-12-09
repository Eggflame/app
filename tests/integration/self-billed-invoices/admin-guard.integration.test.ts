import { describe, expect, it } from "vitest";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions/admin-retry";
import { type ActorOverrides, setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import { payout } from "../payouts/scenario";
import { fake } from "../stripe";
import { failedIssuance } from "./scenario";

const actors: Record<string, ActorOverrides> = {
  "a signed-in non-admin": { role: "user" },
  "a signed-out visitor": { signedIn: false },
};

describe("invariant: a non-admin cannot run an admin money action", () => {
  it.each(Object.entries(actors))(
    "refuses %s a self-billed invoice retry",
    async (_name, actor) => {
      const scenario = await failedIssuance();
      const before = await payout(scenario.payoutId);
      setActor(actor);

      const result = await adminRetrySelfBilledInvoiceAction({
        payoutId: scenario.payoutId,
      });

      expect(result).toEqual({ serverError: "Unauthorized" });
      expect(fake.services.requests()).toEqual([]);
      expect(await payout(scenario.payoutId)).toEqual(before);
      expect(await prisma.selfBilledInvoice.count()).toBe(0);
    },
  );

  it("lets a signed-in admin retry it", async () => {
    const scenario = await failedIssuance();

    const result = await adminRetrySelfBilledInvoiceAction({
      payoutId: scenario.payoutId,
    });

    expect(result?.data?.status).toBe("issued");
  });
});
