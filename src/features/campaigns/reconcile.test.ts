import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/campaigns/db", () => ({
  getCampaignReconciliationContext: vi.fn(),
  flipCampaignStatus: vi.fn(),
}));

vi.mock("@/features/invoices/db", () => ({
  getPaidInvoiceForCampaign: vi.fn(),
}));

vi.mock("@/features/payouts/release-payout", () => ({
  releasePayout: vi.fn(),
  logReleaseResult: vi.fn(),
  hasTransfer: (result: { kind: string }) =>
    result.kind === "released" ||
    result.kind === "already_released" ||
    result.kind === "issuance_failed",
}));

vi.mock("@/lib/logger");

import {
  flipCampaignStatus,
  getCampaignReconciliationContext,
} from "@/features/campaigns/db";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { getPaidInvoiceForCampaign } from "@/features/invoices/db";
import { releasePayout } from "@/features/payouts/release-payout";
import { resolve } from "@/test/helpers";

type LineItem = {
  deliverable: { status: string } | null;
  creator: { payoutMode: string } | null;
  payouts: {
    id: string;
    stripeTransferId: string | null;
    stripeTransferAmount?: number | null;
    transferAmountReversed?: number | null;
  }[];
};

function context(
  lineItems: LineItem[],
  status = "active",
  archivedAt: Date | null = null,
) {
  return { status, archivedAt, lineItems };
}

function autoApproved(): LineItem {
  return {
    deliverable: { status: "approved" },
    creator: { payoutMode: "auto" },
    payouts: [{ id: "po_1", stripeTransferId: null }],
  };
}

function setContext(ctx: ReturnType<typeof context>) {
  resolve(getCampaignReconciliationContext, ctx);
}

function setInvoicePaid(paid: boolean) {
  resolve(getPaidInvoiceForCampaign, paid ? { id: "inv_1" } : null);
}

describe("reconcileCampaign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(releasePayout, {
      kind: "released",
      payoutId: "po_1",
      transferId: "tr_1",
      amountCents: 1000,
    });
    resolve(flipCampaignStatus, 1);
  });

  it("returns early when the campaign is missing", async () => {
    resolve(getCampaignReconciliationContext, null);
    await reconcileCampaign("cmp_missing");
    expect(getPaidInvoiceForCampaign).not.toHaveBeenCalled();
    expect(releasePayout).not.toHaveBeenCalled();
    expect(flipCampaignStatus).not.toHaveBeenCalled();
  });

  it("skips auto-release and auto-completion for an archived campaign", async () => {
    setContext(context([autoApproved()], "active", new Date("2026-07-01")));
    setInvoicePaid(true);

    await reconcileCampaign("cmp_1");

    expect(releasePayout).not.toHaveBeenCalled();
    expect(flipCampaignStatus).not.toHaveBeenCalled();
  });

  it("releases an auto-mode payout when deliverable approved and invoice paid", async () => {
    setContext(context([autoApproved()]));
    setInvoicePaid(true);

    await reconcileCampaign("cmp_1");

    expect(releasePayout).toHaveBeenCalledWith({ payoutId: "po_1" });
    expect(flipCampaignStatus).toHaveBeenCalledWith(
      "cmp_1",
      "active",
      "completed",
    );
  });

  it("does not release any payout while the invoice is unpaid", async () => {
    setContext(context([autoApproved()]));
    setInvoicePaid(false);

    await reconcileCampaign("cmp_1");

    expect(releasePayout).not.toHaveBeenCalled();
    expect(flipCampaignStatus).not.toHaveBeenCalled();
  });

  it("does not complete while the invoice is unpaid, even when every payout was released early", async () => {
    setContext(
      context([
        {
          deliverable: { status: "approved" },
          creator: { payoutMode: "manual" },
          payouts: [{ id: "po_1", stripeTransferId: "tr_early" }],
        },
        autoApproved(),
      ]),
    );
    setInvoicePaid(false);

    await reconcileCampaign("cmp_1");

    expect(releasePayout).not.toHaveBeenCalled();
    expect(flipCampaignStatus).not.toHaveBeenCalled();
  });

  it("never auto-releases manual-mode payouts, and does not complete while one is pending", async () => {
    setContext(
      context([
        {
          deliverable: { status: "approved" },
          creator: { payoutMode: "manual" },
          payouts: [{ id: "po_manual", stripeTransferId: null }],
        },
      ]),
    );
    setInvoicePaid(true);

    await reconcileCampaign("cmp_1");

    expect(releasePayout).not.toHaveBeenCalled();
    expect(flipCampaignStatus).not.toHaveBeenCalled();
  });

  it("completes once a manual-mode payout is released outside of reconcile", async () => {
    setContext(
      context([
        {
          deliverable: { status: "approved" },
          creator: { payoutMode: "manual" },
          payouts: [{ id: "po_manual", stripeTransferId: "tr_manual" }],
        },
      ]),
    );
    setInvoicePaid(true);

    await reconcileCampaign("cmp_1");

    expect(releasePayout).not.toHaveBeenCalled();
    expect(flipCampaignStatus).toHaveBeenCalledWith(
      "cmp_1",
      "active",
      "completed",
    );
  });

  it("flips on the same call that releases the last pending payout (auto-release completes in one pass)", async () => {
    setContext(
      context([
        autoApproved(),
        {
          deliverable: { status: "approved" },
          creator: { payoutMode: "manual" },
          payouts: [{ id: "po_manual", stripeTransferId: "tr_manual" }],
        },
      ]),
    );
    setInvoicePaid(true);

    await reconcileCampaign("cmp_1");

    expect(releasePayout).toHaveBeenCalledWith({ payoutId: "po_1" });
    expect(flipCampaignStatus).toHaveBeenCalledWith(
      "cmp_1",
      "active",
      "completed",
    );
  });

  it("skips payouts that already have a transfer (idempotent)", async () => {
    setContext(
      context([
        {
          deliverable: { status: "approved" },
          creator: { payoutMode: "auto" },
          payouts: [{ id: "po_done", stripeTransferId: "tr_existing" }],
        },
      ]),
    );
    setInvoicePaid(true);

    await reconcileCampaign("cmp_1");

    expect(releasePayout).not.toHaveBeenCalled();
  });

  it("does not auto-complete while any deliverable is still pending", async () => {
    setContext(
      context([
        autoApproved(),
        {
          deliverable: { status: "pending" },
          creator: { payoutMode: "auto" },
          payouts: [{ id: "po_2", stripeTransferId: null }],
        },
      ]),
    );
    setInvoicePaid(true);

    await reconcileCampaign("cmp_1");

    // The approved line item still releases; the pending one does not.
    expect(releasePayout).toHaveBeenCalledTimes(1);
    expect(releasePayout).toHaveBeenCalledWith({ payoutId: "po_1" });
    expect(flipCampaignStatus).not.toHaveBeenCalled();
  });

  it("does not complete while a line item has no payout, even when the others are released", async () => {
    setInvoicePaid(true);
    setContext(
      context([
        {
          ...autoApproved(),
          payouts: [{ id: "po_done", stripeTransferId: "tr_done" }],
        },
        { ...autoApproved(), payouts: [] },
      ]),
    );

    await reconcileCampaign("cmp_1");

    expect(flipCampaignStatus).not.toHaveBeenCalled();
  });

  it("does not auto-complete while a line item's only transfer is fully reversed", async () => {
    setContext(
      context([
        {
          deliverable: { status: "approved" },
          creator: { payoutMode: "manual" },
          payouts: [
            {
              id: "po_rev",
              stripeTransferId: "tr_rev",
              stripeTransferAmount: 5000,
              transferAmountReversed: 5000,
            },
          ],
        },
      ]),
    );
    setInvoicePaid(true);

    await reconcileCampaign("cmp_1");

    expect(flipCampaignStatus).not.toHaveBeenCalled();
    expect(releasePayout).not.toHaveBeenCalled();
  });

  it("auto-completes when a transfer is only partly reversed", async () => {
    setContext(
      context([
        {
          deliverable: { status: "approved" },
          creator: { payoutMode: "manual" },
          payouts: [
            {
              id: "po_part",
              stripeTransferId: "tr_part",
              stripeTransferAmount: 5000,
              transferAmountReversed: 1000,
            },
          ],
        },
      ]),
    );
    setInvoicePaid(true);

    await reconcileCampaign("cmp_1");

    expect(flipCampaignStatus).toHaveBeenCalledWith(
      "cmp_1",
      "active",
      "completed",
    );
  });

  it("does not flip when the campaign is no longer active", async () => {
    setContext(context([autoApproved()], "completed"));
    setInvoicePaid(true);

    await reconcileCampaign("cmp_1");

    expect(flipCampaignStatus).not.toHaveBeenCalled();
  });

  it("reaches the same end-state whether approval or payment arrives last", async () => {
    // Sequence A: approve first (unpaid), then invoice paid.
    setContext(context([autoApproved()]));
    setInvoicePaid(false);
    await reconcileCampaign("cmp_1");
    expect(releasePayout).not.toHaveBeenCalled();
    expect(flipCampaignStatus).not.toHaveBeenCalled();

    setInvoicePaid(true);
    await reconcileCampaign("cmp_1");
    expect(releasePayout).toHaveBeenCalledWith({ payoutId: "po_1" });
    expect(flipCampaignStatus).toHaveBeenCalledWith(
      "cmp_1",
      "active",
      "completed",
    );

    // Sequence B: pay first (deliverable pending), then approve.
    vi.clearAllMocks();
    resolve(flipCampaignStatus, 1);
    const pending: LineItem = {
      deliverable: { status: "pending" },
      creator: { payoutMode: "auto" },
      payouts: [{ id: "po_1", stripeTransferId: null }],
    };
    setContext(context([pending]));
    setInvoicePaid(true);
    await reconcileCampaign("cmp_1");
    expect(releasePayout).not.toHaveBeenCalled();
    expect(flipCampaignStatus).not.toHaveBeenCalled();

    setContext(context([autoApproved()]));
    await reconcileCampaign("cmp_1");
    expect(releasePayout).toHaveBeenCalledWith({ payoutId: "po_1" });
    expect(flipCampaignStatus).toHaveBeenCalledWith(
      "cmp_1",
      "active",
      "completed",
    );
  });
});
