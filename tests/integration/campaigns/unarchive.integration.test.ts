import { describe, expect, it } from "vitest";
import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions/admin-set-campaign-archived";
import { adminApproveDeliverableAction } from "@/features/deliverables/actions/admin-deliverable";
import { STRIPE_ROUTES } from "../../fakes";
import {
  createdTransfers,
  deliverWebhook,
  payBrandInvoice,
} from "../payouts/scenario";
import { fake } from "../stripe";
import {
  activeCampaign,
  campaign,
  campaignRows,
  latestInvoice,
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

async function archive(campaignId: string) {
  const result = await adminSetCampaignArchivedAction({
    campaignId,
    archived: true,
  });
  const archivedAt = result?.data?.archivedAt;
  if (!archivedAt) throw new Error(`Archive: ${result?.serverError}`);
  return archivedAt;
}

async function unarchive(campaignId: string, archivedAt?: Date) {
  return await adminSetCampaignArchivedAction({
    campaignId,
    archived: false,
    archivedAt,
  });
}

/** An approved campaign whose brand paid its invoice while it was archived. */
async function paidWhileArchived(payoutMode: "auto" | "manual" = "auto") {
  const active = await activeCampaign({ amounts: [300, 200], payoutMode });
  await approveAll(active.campaignId);
  const archivedAt = await archive(active.campaignId);
  await payBrandInvoice(active.invoice.stripeInvoiceId);
  return { ...active, archivedAt };
}

async function transfersOf(campaignId: string) {
  const rows = await payouts(campaignId);
  return rows.flatMap((row) => createdTransfers(row.id));
}

describe("invariant: unarchiving reconciles a campaign as if it had never been archived", () => {
  it("unarchiving a campaign paid while archived releases its ready auto payouts and completes it", async () => {
    const paid = await paidWhileArchived();
    expect(await transfersOf(paid.campaignId)).toEqual([]);

    const result = await unarchive(paid.campaignId);

    expect(result?.data).toEqual({ id: paid.campaignId, archivedAt: null });
    expect((await latestInvoice(paid.campaignId)).stripeInvoiceStatus).toBe(
      "paid",
    );
    expect(
      (await payouts(paid.campaignId)).map((row) => row.stripeTransferId),
    ).toEqual([expect.any(String), expect.any(String)]);
    expect(await campaign(paid.campaignId)).toMatchObject({
      status: "completed",
      archivedAt: null,
    });
  });

  it("unarchiving leaves manual-mode payouts unreleased", async () => {
    const paid = await paidWhileArchived("manual");

    await unarchive(paid.campaignId);

    expect(await transfersOf(paid.campaignId)).toEqual([]);
    expect(await campaign(paid.campaignId)).toMatchObject({
      status: "active",
      archivedAt: null,
    });
  });

  it("unarchiving twice creates no second transfer", async () => {
    const paid = await paidWhileArchived();
    await unarchive(paid.campaignId);
    await archive(paid.campaignId);

    await unarchive(paid.campaignId);

    expect(await transfersOf(paid.campaignId)).toHaveLength(2);
    expect(fake.services.requests(STRIPE_ROUTES.createTransfer)).toHaveLength(
      2,
    );
  });

  it("unarchiving a campaign with an unpaid invoice releases nothing", async () => {
    const active = await activeCampaign({ payoutMode: "auto" });
    await approveAll(active.campaignId);
    await archive(active.campaignId);

    await unarchive(active.campaignId);

    expect(await transfersOf(active.campaignId)).toEqual([]);
    expect(await campaign(active.campaignId)).toMatchObject({
      status: "active",
      archivedAt: null,
    });
  });

  it("undo archive behaves the same as unarchive", async () => {
    const paid = await paidWhileArchived();

    const result = await unarchive(paid.campaignId, paid.archivedAt);

    expect(result?.data).toEqual({ id: paid.campaignId, archivedAt: null });
    expect(await transfersOf(paid.campaignId)).toHaveLength(2);
    expect((await campaign(paid.campaignId)).status).toBe("completed");
  });

  it("a release failure after unarchive keeps the campaign unarchived, and a later event retries it", async () => {
    const paid = await paidWhileArchived();
    await fake.client.setBalance([{ amount: 0, currency: "eur" }]);

    const result = await unarchive(paid.campaignId);

    expect(result?.data).toEqual({ id: paid.campaignId, archivedAt: null });
    expect(await transfersOf(paid.campaignId)).toEqual([]);
    expect(await campaign(paid.campaignId)).toMatchObject({
      status: "active",
      archivedAt: null,
    });

    await fake.client.setBalance([{ amount: 1_000_000, currency: "eur" }]);
    await deliverWebhook("balance.available", { object: "balance" });

    expect(await transfersOf(paid.campaignId)).toHaveLength(2);
    expect((await campaign(paid.campaignId)).status).toBe("completed");
  });
});
