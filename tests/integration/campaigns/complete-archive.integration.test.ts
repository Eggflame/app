import { describe, expect, it } from "vitest";
import {
  adminTransitionCampaignStatusAction,
  adminUpdateCampaignAction,
} from "@/features/campaigns/actions/admin-campaign";
import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions/admin-set-campaign-archived";
import { setCampaignArchivedAt } from "@/features/campaigns/db";
import { LOCKED_CAMPAIGN_MESSAGE } from "@/features/campaigns/lock";
import { adminApproveDeliverableAction } from "@/features/deliverables/actions/admin-deliverable";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { prisma } from "../../helpers/db";
import { createdTransfers, payBrandInvoice } from "../payouts/scenario";
import { fake } from "../stripe";
import {
  activeCampaign,
  campaign,
  campaignRows,
  draftCampaign,
  payouts,
} from "./scenario";

async function approveAll(campaignId: string) {
  const { lineItems } = await campaignRows(campaignId);
  for (const item of lineItems) {
    const result = await adminApproveDeliverableAction({
      deliverableId: item.deliverable?.id ?? "",
    });
    expect(result?.serverError).toBeUndefined();
  }
}

describe("completing a campaign", () => {
  it("releases an auto-mode payout and completes when approval comes after payment", async () => {
    const active = await activeCampaign({ payoutMode: "auto" });
    await payBrandInvoice(active.invoice.stripeInvoiceId);
    expect((await campaign(active.campaignId)).status).toBe("active");

    await approveAll(active.campaignId);

    const [payout] = await payouts(active.campaignId);
    expect(createdTransfers(payout.id)).toHaveLength(1);
    expect(payout.stripeTransferId).toBe(createdTransfers(payout.id)[0].id);
    expect(await campaign(active.campaignId)).toMatchObject({
      status: "completed",
      completedAt: expect.any(Date),
    });
  });

  it("releases and completes when payment comes after approval", async () => {
    const active = await activeCampaign({
      amounts: [300, 200],
      payoutMode: "auto",
    });
    await approveAll(active.campaignId);
    expect(fake.services.requests("POST /v1/transfers")).toEqual([]);

    await payBrandInvoice(active.invoice.stripeInvoiceId);

    const released = await payouts(active.campaignId);
    expect(released.map((p) => Boolean(p.stripeTransferId))).toEqual([
      true,
      true,
    ]);
    expect((await campaign(active.campaignId)).status).toBe("completed");
  });

  it("does not complete while a deliverable is pending", async () => {
    const active = await activeCampaign({
      amounts: [300, 200],
      payoutMode: "auto",
    });
    await payBrandInvoice(active.invoice.stripeInvoiceId);
    const [first] = (await campaignRows(active.campaignId)).lineItems;

    await adminApproveDeliverableAction({
      deliverableId: first.deliverable?.id ?? "",
    });

    const rows = await campaignRows(active.campaignId);
    expect(rows.status).toBe("active");
    expect(
      rows.payouts.filter((p) => p.stripeTransferId).map((p) => p.lineItemId),
    ).toEqual([first.id]);
  });

  it("never auto-releases a manual-mode payout, and completes once the admin releases it", async () => {
    const active = await activeCampaign({ payoutMode: "manual" });
    await approveAll(active.campaignId);
    await payBrandInvoice(active.invoice.stripeInvoiceId);

    const [payout] = await payouts(active.campaignId);
    expect(payout.stripeTransferId).toBeNull();
    expect((await campaign(active.campaignId)).status).toBe("active");

    await adminReleaseSinglePayoutAction({ payoutId: payout.id });

    expect((await campaign(active.campaignId)).status).toBe("completed");
  });

  it("does not complete while the invoice is unpaid, even with every payout released early", async () => {
    const active = await activeCampaign();
    await approveAll(active.campaignId);
    const [payout] = await payouts(active.campaignId);

    await adminReleaseSinglePayoutAction({
      payoutId: payout.id,
      allowUnpaidInvoice: true,
    });

    expect(
      (await payouts(active.campaignId))[0].stripeTransferId,
    ).not.toBeNull();
    expect((await campaign(active.campaignId)).status).toBe("active");
  });

  it("does not complete while a line item has no payout", async () => {
    const active = await activeCampaign({
      amounts: [300, 200],
      payoutMode: "auto",
    });
    const [, second] = await payouts(active.campaignId);
    await prisma.payout.delete({ where: { id: second.id } });
    await approveAll(active.campaignId);

    await payBrandInvoice(active.invoice.stripeInvoiceId);

    expect((await campaign(active.campaignId)).status).toBe("active");
  });

  it("is never a manual transition", async () => {
    const active = await activeCampaign();

    const result = await adminTransitionCampaignStatusAction({
      campaignId: active.campaignId,
      newStatus: "completed",
    });

    expect(result?.serverError).toBe(
      'Cannot transition campaign from "active" to "completed"',
    );
    expect((await campaign(active.campaignId)).status).toBe("active");
  });
});

describe("archiving a campaign", () => {
  it.each(["active", "completed", "cancelled"] as const)(
    "archives and unarchives a %s campaign",
    async (status) => {
      const active = await activeCampaign();
      if (status !== "active") {
        await prisma.campaign.update({
          where: { id: active.campaignId },
          data: { status },
        });
      }

      const archived = await adminSetCampaignArchivedAction({
        campaignId: active.campaignId,
        archived: true,
      });
      const archivedAt = (await campaign(active.campaignId)).archivedAt;
      const unarchived = await adminSetCampaignArchivedAction({
        campaignId: active.campaignId,
        archived: false,
        archivedAt: archivedAt ?? undefined,
      });

      expect(archived?.data).toEqual({
        id: active.campaignId,
        archivedAt: archivedAt,
      });
      expect(archivedAt).toBeInstanceOf(Date);
      expect(unarchived?.data).toEqual({
        id: active.campaignId,
        archivedAt: null,
      });
      expect((await campaign(active.campaignId)).archivedAt).toBeNull();
    },
  );

  it("refuses a draft", async () => {
    const draft = await draftCampaign();

    const result = await adminSetCampaignArchivedAction({
      campaignId: draft.campaignId,
      archived: true,
    });

    expect(result?.serverError).toBe(
      "Drafts cannot be archived. Delete them instead.",
    );
    expect((await campaign(draft.campaignId)).archivedAt).toBeNull();
  });

  it("refuses to archive twice, and keeps the first archive time", async () => {
    const active = await activeCampaign();
    await adminSetCampaignArchivedAction({
      campaignId: active.campaignId,
      archived: true,
    });
    const first = (await campaign(active.campaignId)).archivedAt;

    const again = await adminSetCampaignArchivedAction({
      campaignId: active.campaignId,
      archived: true,
    });

    expect(again?.serverError).toBe("Campaign is already archived");
    expect((await campaign(active.campaignId)).archivedAt).toEqual(first);
  });

  it("refuses an unarchive from a stale page that saw an older archive", async () => {
    const active = await activeCampaign();
    await adminSetCampaignArchivedAction({
      campaignId: active.campaignId,
      archived: true,
    });

    const result = await adminSetCampaignArchivedAction({
      campaignId: active.campaignId,
      archived: false,
      archivedAt: new Date("2020-01-01T00:00:00Z"),
    });

    expect(result?.serverError).toBe(
      "Campaign changed since it was archived. Refresh and try again.",
    );
    expect((await campaign(active.campaignId)).archivedAt).not.toBeNull();
  });

  it("refuses an unknown campaign", async () => {
    expect(
      await adminSetCampaignArchivedAction({
        campaignId: "6b0000000000000000000000",
        archived: true,
      }),
    ).toEqual({ serverError: "Campaign not found" });
  });

  it("locks edits, approval and payout release until unarchived", async () => {
    const active = await activeCampaign({
      amounts: [300, 200],
      payoutMode: "manual",
    });
    const [approved, pending] = (await campaignRows(active.campaignId))
      .lineItems;
    await adminApproveDeliverableAction({
      deliverableId: approved.deliverable?.id ?? "",
    });
    await payBrandInvoice(active.invoice.stripeInvoiceId);
    await adminSetCampaignArchivedAction({
      campaignId: active.campaignId,
      archived: true,
    });
    const rows = await campaignRows(active.campaignId);
    const releasable = rows.payouts.find((p) => p.lineItemId === approved.id);
    fake.services.clearTraffic();

    const edit = await adminUpdateCampaignAction({
      id: active.campaignId,
      brandId: active.brand.brandId,
      data: { name: "Renamed" },
    });
    const approve = await adminApproveDeliverableAction({
      deliverableId: pending.deliverable?.id ?? "",
    });
    const release = await adminReleaseSinglePayoutAction({
      payoutId: releasable?.id ?? "",
    });

    expect(edit?.serverError).toBe(LOCKED_CAMPAIGN_MESSAGE);
    expect(approve?.serverError).toBe(LOCKED_CAMPAIGN_MESSAGE);
    expect(release?.serverError).toBe(
      "This campaign is archived. Unarchive it to release payouts.",
    );
    expect(fake.services.requests("POST /v1/transfers")).toEqual([]);
    expect(await campaignRows(active.campaignId)).toEqual(rows);

    await adminSetCampaignArchivedAction({
      campaignId: active.campaignId,
      archived: false,
      archivedAt: rows.archivedAt ?? undefined,
    });
    const unlocked = await adminReleaseSinglePayoutAction({
      payoutId: releasable?.id ?? "",
    });
    expect(unlocked?.data?.amount).toBe(30_000);
  });

  it("an internal-notes edit still saves on an archived campaign", async () => {
    const active = await activeCampaign();
    await adminSetCampaignArchivedAction({
      campaignId: active.campaignId,
      archived: true,
    });

    const result = await adminUpdateCampaignAction({
      id: active.campaignId,
      brandId: active.brand.brandId,
      data: { internalNotes: "Brand asked to pause." },
    });

    expect(result?.serverError).toBeUndefined();
    expect((await campaign(active.campaignId)).internalNotes).toBe(
      "Brand asked to pause.",
    );
  });

  it("never stamps a draft, even when the action's status read is stale", async () => {
    const draft = await draftCampaign();

    expect(await setCampaignArchivedAt(draft.campaignId, new Date())).toBe(0);
    expect((await campaign(draft.campaignId)).archivedAt).toBeNull();
  });

  it("skips auto-release and completion when the brand pays an archived campaign", async () => {
    const active = await activeCampaign({ payoutMode: "auto" });
    await approveAll(active.campaignId);
    await adminSetCampaignArchivedAction({
      campaignId: active.campaignId,
      archived: true,
    });

    await payBrandInvoice(active.invoice.stripeInvoiceId);

    expect(fake.services.requests("POST /v1/transfers")).toEqual([]);
    expect((await campaign(active.campaignId)).status).toBe("active");
  });
});
