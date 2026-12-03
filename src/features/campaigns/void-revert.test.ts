import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

vi.mock("@/features/campaigns/draft-invoice", () => ({
  ensureDraftInvoice: vi.fn(),
  isStripeDraftInvoiceError: vi.fn(() => false),
}));

import {
  ensureDraftInvoice,
  isStripeDraftInvoiceError,
} from "@/features/campaigns/draft-invoice";
import { voidRevertCampaign } from "@/features/campaigns/void-revert";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

function setCampaign(
  overrides: {
    status?: string;
    archivedAt?: Date | null;
    invoices?: { stripeInvoiceStatus: string | null }[];
    payouts?: {
      id: string;
      transferAttemptedAt?: Date | null;
      stripeTransferId?: string | null;
      stripeTransferAmount?: number | null;
      transferAmountReversed?: number | null;
    }[];
  } | null = {},
) {
  resolve(
    db.campaign.findUnique,
    overrides === null
      ? null
      : {
          id: "cmp_1",
          status: overrides.status ?? "active",
          archivedAt: overrides.archivedAt ?? null,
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
  resolve(ensureDraftInvoice, {
    kind: "synced",
    invoice: { id: "inv_1", stripeInvoiceId: "in_1" },
  });
});

describe("voidRevertCampaign", () => {
  it("does not revert an archived campaign and warns", async () => {
    setCampaign({ archivedAt: new Date("2026-07-01") });

    const result = await voidRevertCampaign("cmp_1");

    expect(result.kind).toBe("skipped");
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      { campaignId: "cmp_1" },
      expect.stringContaining("archived"),
    );
  });

  it("drops the pending payouts and flips the campaign back to draft", async () => {
    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({ kind: "reverted" });
    expect(db.payout.deleteMany).toHaveBeenCalledWith({
      where: {
        campaignId: "cmp_1",
        AND: [
          {
            OR: [
              { stripeTransferId: null },
              { stripeTransferId: { isSet: false } },
            ],
          },
          {
            OR: [
              { transferAttemptedAt: null },
              { transferAttemptedAt: { isSet: false } },
            ],
          },
        ],
      },
    });
    expect(db.campaign.updateMany).toHaveBeenCalledWith({
      where: { id: "cmp_1", status: "active" },
      data: { status: "draft" },
    });
  });

  it("keeps a payout with an unrecorded transfer attempt and warns", async () => {
    setCampaign({
      payouts: [
        { id: "pay_1" },
        { id: "pay_2", transferAttemptedAt: new Date("2026-07-01") },
      ],
    });

    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({ kind: "reverted" });
    expect(logger.warn).toHaveBeenCalledWith(
      { campaignId: "cmp_1", payoutIds: ["pay_2"] },
      expect.stringContaining("transfer attempt"),
    );
  });

  it("does not warn when no payout has an unrecorded attempt", async () => {
    await voidRevertCampaign("cmp_1");

    expect(logger.warn).not.toHaveBeenCalled();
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

  it("reverts when the only released payout was fully reversed in Stripe", async () => {
    setCampaign({
      payouts: [
        {
          id: "pay_1",
          stripeTransferId: "tr_1",
          stripeTransferAmount: 50_000,
          transferAmountReversed: 50_000,
        },
      ],
    });

    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({ kind: "reverted" });
  });

  it("still refuses when a payout was only partly reversed", async () => {
    setCampaign({
      payouts: [
        {
          id: "pay_1",
          stripeTransferId: "tr_1",
          stripeTransferAmount: 50_000,
          transferAmountReversed: 20_000,
        },
      ],
    });

    const result = await voidRevertCampaign("cmp_1");

    expect(result.kind).toBe("failed");
  });

  it.each(["draft", "cancelled", "completed"])(
    "leaves a %s campaign alone, so voiding only syncs the mirror",
    async (status) => {
      setCampaign({ status });

      const result = await voidRevertCampaign("cmp_1");

      expect(result).toEqual({
        kind: "skipped",
        reason: `Campaign is ${status}, nothing to revert`,
      });
      expect(db.payout.deleteMany).not.toHaveBeenCalled();
      expect(db.campaign.updateMany).not.toHaveBeenCalled();
    },
  );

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

  it("re-mints the draft invoice after flipping back to draft", async () => {
    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({ kind: "reverted" });
    expect(ensureDraftInvoice).toHaveBeenCalledOnce();
  });

  it("swallows a failed re-mint: logs a warning but still reports reverted", async () => {
    resolve(ensureDraftInvoice, {
      kind: "failed",
      reason: "This brand has no Stripe customer yet.",
    });

    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({ kind: "reverted" });
    expect(logger.warn).toHaveBeenCalledWith(
      {
        campaignId: "cmp_1",
        reason: "This brand has no Stripe customer yet.",
      },
      "Could not re-mint the draft invoice after reverting a campaign to draft",
    );
  });

  it("swallows a thrown Stripe error from the re-mint and still reports reverted", async () => {
    vi.mocked(ensureDraftInvoice).mockRejectedValue(
      new Error("Stripe could not save the draft invoice: Stripe is down"),
    );
    vi.mocked(isStripeDraftInvoiceError).mockReturnValue(true);

    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({ kind: "reverted" });
    expect(logger.warn).toHaveBeenCalledWith(
      {
        campaignId: "cmp_1",
        reason: "Stripe could not save the draft invoice: Stripe is down",
      },
      "Could not re-mint the draft invoice after reverting a campaign to draft",
    );
  });

  it("does not call ensureDraftInvoice when the campaign vanished before the re-mint read", async () => {
    vi.mocked(db.campaign.findUnique)
      .mockResolvedValueOnce({
        id: "cmp_1",
        status: "active",
        invoices: [{ stripeInvoiceStatus: "void" }],
        payouts: [{ id: "pay_1" }],
      } as never)
      .mockResolvedValueOnce(null as never);

    const result = await voidRevertCampaign("cmp_1");

    expect(result).toEqual({ kind: "reverted" });
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
  });
});
