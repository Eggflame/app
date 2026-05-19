import { describe, expect, it } from "vitest";
import {
  canDeleteChannel,
  invoiceableCampaigns,
  type ReleasablePayoutGateInput,
  releasablePayoutGate,
  verifiedCreatorsOnly,
} from "./eligibility";

describe("verifiedCreatorsOnly", () => {
  it("keeps only creators whose stripeVerified flag is true", () => {
    const input = [
      { id: "a", stripeVerified: true },
      { id: "b", stripeVerified: false },
      { id: "c", stripeVerified: true },
    ];
    expect(verifiedCreatorsOnly(input).map((c) => c.id)).toEqual(["a", "c"]);
  });

  it("preserves additional fields on the input shape", () => {
    const [out] = verifiedCreatorsOnly([
      { id: "a", stripeVerified: true, name: "Ada", extras: { followers: 1 } },
    ]);
    expect(out.name).toBe("Ada");
    expect(out.extras.followers).toBe(1);
  });

  it("returns an empty array when nothing matches", () => {
    expect(verifiedCreatorsOnly([{ id: "x", stripeVerified: false }])).toEqual(
      [],
    );
  });
});

describe("invoiceableCampaigns", () => {
  it.each([
    ["draft", false],
    ["active", true],
    ["completed", true],
    ["cancelled", false],
  ])("status %s -> kept: %s", (status, kept) => {
    const out = invoiceableCampaigns([{ id: "1", status }]);
    expect(out.length).toBe(kept ? 1 : 0);
  });

  it("filters across a mixed batch", () => {
    const ids = invoiceableCampaigns([
      { id: "a", status: "draft" },
      { id: "b", status: "active" },
      { id: "c", status: "cancelled" },
      { id: "d", status: "completed" },
    ]).map((c) => c.id);
    expect(ids).toEqual(["b", "d"]);
  });
});

describe("releasablePayoutGate", () => {
  const happy: ReleasablePayoutGateInput = {
    payout: { stripeTransferId: null },
    invoice: { stripeInvoiceStatus: "paid" },
    campaign: { status: "completed" },
    lineItem: { amount: 1000 },
  };

  it("allows when every gate passes", () => {
    expect(releasablePayoutGate(happy)).toEqual({ allowed: true });
  });

  it("blocks when the payout has already been transferred", () => {
    const out = releasablePayoutGate({
      ...happy,
      payout: { stripeTransferId: "tr_123" },
    });
    expect(out).toEqual({ allowed: false, reason: "Payout already released" });
  });

  it.each([
    "draft",
    "active",
    "cancelled",
  ])("blocks when campaign is %s (not completed)", (status) => {
    const out = releasablePayoutGate({ ...happy, campaign: { status } });
    expect(out.allowed).toBe(false);
    if (!out.allowed) expect(out.reason).toMatch(/completed/i);
  });

  it("blocks when invoice is missing", () => {
    const out = releasablePayoutGate({ ...happy, invoice: null });
    expect(out).toEqual({
      allowed: false,
      reason: "Invoice must be paid first",
    });
  });

  it.each([
    "draft",
    "open",
    "uncollectible",
    "void",
  ])("blocks when invoice status is %s (not paid)", (status) => {
    const out = releasablePayoutGate({
      ...happy,
      invoice: { stripeInvoiceStatus: status },
    });
    expect(out.allowed).toBe(false);
    if (!out.allowed) expect(out.reason).toMatch(/paid/i);
  });

  it("blocks when amount is zero or negative", () => {
    expect(
      releasablePayoutGate({ ...happy, lineItem: { amount: 0 } }).allowed,
    ).toBe(false);
    expect(
      releasablePayoutGate({ ...happy, lineItem: { amount: -1 } }).allowed,
    ).toBe(false);
  });

  it("blocks when lineItem is null", () => {
    expect(releasablePayoutGate({ ...happy, lineItem: null }).allowed).toBe(
      false,
    );
  });

  it("returns the most actionable reason first (already-released wins over the rest)", () => {
    const out = releasablePayoutGate({
      payout: { stripeTransferId: "tr_1" },
      invoice: null,
      campaign: { status: "draft" },
      lineItem: { amount: 0 },
    });
    expect(out).toEqual({ allowed: false, reason: "Payout already released" });
  });
});

describe("canDeleteChannel", () => {
  it("blocks deletion when only one channel remains", () => {
    expect(canDeleteChannel(1)).toEqual({
      allowed: false,
      reason: "A creator must have at least one channel",
    });
  });

  it("blocks when channelCount is 0 (defensive)", () => {
    expect(canDeleteChannel(0).allowed).toBe(false);
  });

  it("allows deletion when there are 2 or more channels", () => {
    expect(canDeleteChannel(2)).toEqual({ allowed: true });
    expect(canDeleteChannel(5)).toEqual({ allowed: true });
  });
});
