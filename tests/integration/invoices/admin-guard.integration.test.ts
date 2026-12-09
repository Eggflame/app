import { describe, expect, it } from "vitest";
import { adminIssueReplacementInvoiceAction } from "@/features/invoices/actions/admin-issue-replacement-invoice";
import { adminRetryCampaignInvoiceAction } from "@/features/invoices/actions/admin-retry-campaign-invoice";
import { adminVoidInvoiceAction } from "@/features/invoices/actions/admin-void-invoice";
import { type ActorOverrides, setActor } from "@/test/actor";
import { activeCampaign } from "../payouts/scenario";
import { fake } from "../stripe";
import { campaignState, invoiceRow } from "./scenario";

type Scenario = Awaited<ReturnType<typeof activeCampaign>> & {
  invoiceId: string;
};

const actions: Record<string, (scenario: Scenario) => Promise<unknown>> = {
  "void a brand invoice": (scenario) =>
    adminVoidInvoiceAction({ invoiceId: scenario.invoiceId }),
  "retry a campaign's brand invoice": (scenario) =>
    adminRetryCampaignInvoiceAction({
      campaignId: scenario.campaign.campaignId,
    }),
  "issue a replacement invoice": (scenario) =>
    adminIssueReplacementInvoiceAction({
      campaignId: scenario.campaign.campaignId,
    }),
};

const actors: Record<string, ActorOverrides> = {
  "a signed-in non-admin": { role: "user" },
  "a signed-out visitor": { signedIn: false },
};

async function openInvoice(): Promise<Scenario> {
  const scenario = await activeCampaign({ lineAmounts: [30_000] });
  const { id } = await invoiceRow(scenario.stripeInvoiceId);
  return { ...scenario, invoiceId: id };
}

describe("invariant: a non-admin cannot run an admin money action", () => {
  describe.each(Object.entries(actors))("as %s", (_name, actor) => {
    it.each(Object.entries(actions))("cannot %s", async (_action, run) => {
      const scenario = await openInvoice();
      const before = await campaignState(scenario.campaign.campaignId);
      setActor(actor);

      const result = await run(scenario);

      expect(result).toEqual({ serverError: "Unauthorized" });
      expect(fake.services.requests()).toEqual([]);
      expect(await campaignState(scenario.campaign.campaignId)).toEqual(before);
    });
  });

  it("lets a signed-in admin void the invoice", async () => {
    const scenario = await openInvoice();

    const result = await actions["void a brand invoice"](scenario);

    expect(result).toEqual({ data: { ok: true, reverted: true } });
  });
});
