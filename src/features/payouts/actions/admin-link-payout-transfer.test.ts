import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/logger");

vi.mock("@/features/payouts/link-transfer", () => ({
  linkPayoutTransfer: vi.fn(),
}));

vi.mock("@/features/campaigns/reconcile", () => ({
  reconcileCampaign: vi.fn(),
}));

import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { adminLinkPayoutTransferAction } from "@/features/payouts/actions/admin-link-payout-transfer";
import { linkPayoutTransfer } from "@/features/payouts/link-transfer";
import { setActor } from "@/test/actor";
import { reject, resolve } from "@/test/helpers";

const linked = {
  kind: "linked",
  payoutId: "po_1",
  campaignId: "cmp_1",
  transferId: "tr_1",
  stripeInvoiceId: "in_1",
} as const;

beforeEach(() => {
  vi.clearAllMocks();
  resolve(linkPayoutTransfer, linked);
  resolve(reconcileCampaign, undefined);
});

describe("adminLinkPayoutTransferAction", () => {
  it("refuses a non-admin", async () => {
    setActor({ role: "user" });

    const result = await adminLinkPayoutTransferAction({
      payoutId: "po_1",
      transferId: "tr_1",
    });

    expect(result?.serverError).toBe("Unauthorized");
    expect(linkPayoutTransfer).not.toHaveBeenCalled();
  });

  it.each([
    ["an empty id", ""],
    ["a payout id", "po_1"],
    ["an id with a space inside", "tr_1 2"],
  ])("rejects %s at the schema boundary", async (_label, transferId) => {
    const result = await adminLinkPayoutTransferAction({
      payoutId: "po_1",
      transferId,
    });

    expect(result?.validationErrors).toBeDefined();
    expect(linkPayoutTransfer).not.toHaveBeenCalled();
  });

  it("links with the derived treatment by default and reconciles", async () => {
    const result = await adminLinkPayoutTransferAction({
      payoutId: "po_1",
      transferId: " tr_1 ",
    });

    expect(linkPayoutTransfer).toHaveBeenCalledWith({
      payoutId: "po_1",
      transferId: "tr_1",
      vatTreatment: undefined,
    });
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
    expect(result?.data).toEqual({
      payoutId: "po_1",
      transferId: "tr_1",
      issuanceFailed: false,
    });
  });

  it("maps amountIncludesVat to the inclusive treatment", async () => {
    await adminLinkPayoutTransferAction({
      payoutId: "po_1",
      transferId: "tr_1",
      amountIncludesVat: true,
    });

    expect(linkPayoutTransfer).toHaveBeenCalledWith({
      payoutId: "po_1",
      transferId: "tr_1",
      vatTreatment: "nl_vat_inclusive",
    });
  });

  it("surfaces a guard rejection as an ActionError and does not reconcile", async () => {
    resolve(linkPayoutTransfer, {
      kind: "rejected",
      payoutId: "po_1",
      transferId: "tr_1",
      reason: "Transfer tr_1 has been reversed",
    });

    const result = await adminLinkPayoutTransferAction({
      payoutId: "po_1",
      transferId: "tr_1",
    });

    expect(result?.serverError).toBe("Transfer tr_1 has been reversed");
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it("returns success with issuanceFailed and still reconciles", async () => {
    resolve(linkPayoutTransfer, {
      kind: "issuance_failed",
      payoutId: "po_1",
      campaignId: "cmp_1",
      transferId: "tr_1",
      reason: "could not issue",
    });

    const result = await adminLinkPayoutTransferAction({
      payoutId: "po_1",
      transferId: "tr_1",
    });

    expect(result?.data).toEqual({
      payoutId: "po_1",
      transferId: "tr_1",
      issuanceFailed: true,
    });
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
  });

  it("keeps the success when reconcile throws", async () => {
    reject(reconcileCampaign, new Error("reconcile failed"));

    const result = await adminLinkPayoutTransferAction({
      payoutId: "po_1",
      transferId: "tr_1",
    });

    expect(result?.data?.issuanceFailed).toBe(false);
  });
});
