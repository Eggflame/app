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
    [
      "draft",
      { status: "draft" },
      "Only an active campaign can get a replacement invoice. This one is draft.",
    ],
    [
      "completed",
      { status: "completed" },
      "Only an active campaign can get a replacement invoice. This one is completed.",
    ],
    [
      "cancelled",
      { status: "cancelled" },
      "Only an active campaign can get a replacement invoice. This one is cancelled.",
    ],
    [
      "archived",
      { archived: true },
      "Unarchive the campaign before issuing a replacement invoice.",
    ],
    [
      "no released payout",
      { hasReleasedPayout: false },
      "No payout was released yet. Void the invoice to return the campaign to draft instead.",
    ],
    [
      "no invoice",
      { latestInvoiceStatus: null },
      "The campaign has no invoice to replace.",
    ],
    [
      "draft invoice",
      { latestInvoiceStatus: "draft" },
      "The current invoice is draft. A replacement is only possible after it is void or uncollectible.",
    ],
    [
      "open invoice",
      { latestInvoiceStatus: "open" },
      "The current invoice is open. A replacement is only possible after it is void or uncollectible.",
    ],
    [
      "paid invoice",
      { latestInvoiceStatus: "paid" },
      "The current invoice is paid. A replacement is only possible after it is void or uncollectible.",
    ],
  ])("refuses a %s campaign", (_name, patch, reason) => {
    expect(canIssueReplacementInvoice({ ...ok, ...patch })).toEqual({
      ok: false,
      reason,
    });
  });
});
