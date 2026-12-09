import { describe, expect, it } from "vitest";
import { canIssueReplacementInvoice } from "@/features/campaigns/replacement-gate";

describe("canIssueReplacementInvoice", () => {
  const ok = {
    status: "active",
    archived: false,
    hasReleasedPayout: true,
    latestInvoiceStatus: "void",
  };

  it("allows an active, unarchived campaign with a released payout and a void or uncollectible latest invoice", () => {
    expect(canIssueReplacementInvoice(ok)).toEqual({ ok: true });
    expect(
      canIssueReplacementInvoice({
        ...ok,
        latestInvoiceStatus: "uncollectible",
      }),
    ).toEqual({ ok: true });
  });

  it.each([
    ["draft", { status: "draft" }],
    ["completed", { status: "completed" }],
    ["cancelled", { status: "cancelled" }],
    ["archived", { archived: true }],
    ["no released payout", { hasReleasedPayout: false }],
    ["no invoice", { latestInvoiceStatus: null }],
    ["draft invoice", { latestInvoiceStatus: "draft" }],
    ["open invoice", { latestInvoiceStatus: "open" }],
    ["paid invoice", { latestInvoiceStatus: "paid" }],
  ])("refuses a %s campaign", (_name, patch) => {
    const result = canIssueReplacementInvoice({ ...ok, ...patch });
    expect(result.ok).toBe(false);
  });
});
