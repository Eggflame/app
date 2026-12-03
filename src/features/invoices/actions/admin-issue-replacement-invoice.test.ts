import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/features/campaigns/replacement-invoice", () => ({
  issueReplacementInvoice: vi.fn(),
}));

import { issueReplacementInvoice } from "@/features/campaigns/replacement-invoice";
import { adminIssueReplacementInvoiceAction } from "@/features/invoices/actions/admin-issue-replacement-invoice";
import { resolve } from "@/test/helpers";

beforeEach(() => vi.clearAllMocks());

describe("adminIssueReplacementInvoiceAction", () => {
  it("rejects an empty campaign id at the schema boundary", async () => {
    const result = await adminIssueReplacementInvoiceAction({ campaignId: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(issueReplacementInvoice).not.toHaveBeenCalled();
  });

  it("returns the new invoice id", async () => {
    resolve(issueReplacementInvoice, {
      kind: "issued",
      invoice: { id: "inv_new" },
    });

    const result = await adminIssueReplacementInvoiceAction({
      campaignId: "cmp_1",
    });

    expect(result?.data).toEqual({ id: "inv_new" });
  });

  it("surfaces the gate's reason as the action error", async () => {
    resolve(issueReplacementInvoice, {
      kind: "failed",
      reason: "The current invoice is open.",
    });

    const result = await adminIssueReplacementInvoiceAction({
      campaignId: "cmp_1",
    });

    expect(result?.serverError).toBe("The current invoice is open.");
  });
});
