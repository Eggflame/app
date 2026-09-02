import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

import { voidRevertCampaign } from "@/features/campaigns/void-revert";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

function setCampaign(
  overrides: {
    status?: string;
    invoices?: { stripeInvoiceStatus: string | null }[];
    payouts?: { id: string; stripeTransferId?: string | null }[];
  } | null = {},
) {
  resolve(
    db.campaign.findUnique,
    overrides === null
      ? null
      : {
          id: "cmp_1",
          status: overrides.status ?? "active",
          invoices: overrides.invoices ?? [{ stripeInvoiceStatus: "void" }],
          payouts: overrides.payouts ?? [{ id: "pay_1" }],
        },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  setCampaign();
  resolve(db.campaign.updateMany, { count: 1 });
  resolve(db.payout.deleteMany, { count: 1 });
});

describe("voidRevertCampaign", () => {
  it("drops the pending payouts and flips the campaign back to draft", async () => {
    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({ kind: "reverted" });
    expect(db.payout.deleteMany).toHaveBeenCalledWith({
      where: { campaignId: "cmp_1" },
    });
    expect(db.campaign.updateMany).toHaveBeenCalledWith({
      where: { id: "cmp_1", status: "active" },
      data: { status: "draft" },
    });
  });

  it("removes the payouts before the status flip", async () => {
    await voidRevertCampaign("cmp_1");

    expect(
      vi.mocked(db.payout.deleteMany).mock.invocationCallOrder[0],
    ).toBeLessThan(
      vi.mocked(db.campaign.updateMany).mock.invocationCallOrder[0],
    );
  });

  it("skips the payout delete when there is nothing pending", async () => {
    setCampaign({ payouts: [] });

    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({ kind: "reverted" });
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
  });

  it("refuses once money has left for a creator", async () => {
    setCampaign({ payouts: [{ id: "pay_1", stripeTransferId: "tr_1" }] });

    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({
      kind: "failed",
      reason:
        "A payout has already been released to a creator. Reverse the transfer in Stripe before returning this campaign to draft.",
    });
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    "draft",
    "cancelled",
    "completed",
  ])("leaves a %s campaign alone, so voiding only syncs the mirror", async (status) => {
    setCampaign({ status });

    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({
      kind: "skipped",
      reason: `Campaign is ${status}, nothing to revert`,
    });
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });

  it("does nothing on a redelivery once the campaign was re-activated on a fresh invoice", async () => {
    setCampaign({
      invoices: [
        { stripeInvoiceStatus: "void" },
        { stripeInvoiceStatus: "open" },
      ],
    });

    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({
      kind: "skipped",
      reason: "Campaign still has a live invoice",
    });
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });

  it("reports a lost race when the guarded flip matches nothing", async () => {
    resolve(db.campaign.updateMany, { count: 0 });

    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({
      kind: "failed",
      reason:
        "Campaign status was changed by another request. Refresh and try again.",
    });
  });

  it("fails on an unknown campaign", async () => {
    setCampaign(null);

    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({ kind: "failed", reason: "Campaign not found" });
  });
});
