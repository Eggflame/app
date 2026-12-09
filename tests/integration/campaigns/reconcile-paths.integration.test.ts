import { describe, expect, it } from "vitest";
import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions/admin-set-campaign-archived";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { adminApproveDeliverableAction } from "@/features/deliverables/actions/admin-deliverable";
import { prisma } from "../../helpers/db";
import { captureLogs } from "../logs";
import { payBrandInvoice } from "../payouts/scenario";
import { fake } from "../stripe";
import {
  activeCampaign,
  campaign,
  campaignRows,
  logEntries,
  payouts,
} from "./scenario";

async function approveAll(campaignId: string) {
  const { lineItems } = await campaignRows(campaignId);
  for (const item of lineItems) {
    if (!item.deliverable) continue;
    const result = await adminApproveDeliverableAction({
      deliverableId: item.deliverable.id,
    });
    expect(result?.serverError).toBeUndefined();
  }
}

describe("reconciling a campaign", () => {
  it("logs the completion once the last payout is released", async () => {
    const active = await activeCampaign({ payoutMode: "auto" });
    await approveAll(active.campaignId);
    const logged = captureLogs();

    await payBrandInvoice(active.invoice.stripeInvoiceId);

    expect((await campaign(active.campaignId)).status).toBe("completed");
    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "INFO",
        message:
          "Campaign auto-completed: all deliverables approved, invoice paid, and every payout released",
        campaignId: active.campaignId,
      }),
    );
  });

  it("treats a line item with no deliverable as pending: it releases the others and does not complete", async () => {
    const active = await activeCampaign({
      amounts: [300, 200],
      payoutMode: "auto",
    });
    const [kept, orphaned] = (await campaignRows(active.campaignId)).lineItems;
    await prisma.deliverable.delete({ where: { lineItemId: orphaned.id } });
    await approveAll(active.campaignId);

    await payBrandInvoice(active.invoice.stripeInvoiceId);

    const rows = await payouts(active.campaignId);
    const released = rows.filter((p) => p.stripeTransferId);
    expect(released.map((p) => p.lineItemId)).toEqual([kept.id]);
    expect((await campaign(active.campaignId)).status).toBe("active");
  });

  it("logs and skips an archived campaign", async () => {
    const active = await activeCampaign({ payoutMode: "auto" });
    await approveAll(active.campaignId);
    await adminSetCampaignArchivedAction({
      campaignId: active.campaignId,
      archived: true,
    });
    await fake.client.payInvoice(active.invoice.stripeInvoiceId);
    const logged = captureLogs();

    await reconcileCampaign(active.campaignId);

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "INFO",
        message:
          "reconcileCampaign: campaign is archived, skipping auto-release and auto-completion",
        campaignId: active.campaignId,
      }),
    );
  });

  it("logs a campaign that does not exist, called directly", async () => {
    const logged = captureLogs();

    await reconcileCampaign("6b0000000000000000000000");

    expect(logEntries(logged)).toEqual([
      expect.objectContaining({
        severity: "WARN",
        message: "reconcileCampaign: campaign not found",
        campaignId: "6b0000000000000000000000",
      }),
    ]);
  });
});
