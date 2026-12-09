import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

vi.mock("@/features/self-billed-invoices/issue-for-payout", () => ({
  issueForPayout: vi.fn(),
}));

vi.mock("@/lib/logger");

import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions/admin-retry";
import { issueForPayout } from "@/features/self-billed-invoices/issue-for-payout";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

function setPayout(
  payout: {
    selfBillingStatus: "pending" | "issued" | "failed";
    stripeTransferId: string | null;
  } | null,
) {
  resolve(db.payout.findUnique, payout);
}

beforeEach(() => {
  vi.clearAllMocks();
  setPayout({ selfBillingStatus: "failed", stripeTransferId: "tr_1" });
  resolve(issueForPayout, {});
});

describe("adminRetrySelfBilledInvoiceAction", () => {
  it("wraps an issuance failure in a retryable admin-facing error", async () => {
    vi.mocked(issueForPayout).mockRejectedValue(new Error("stripe exploded"));

    const result = await adminRetrySelfBilledInvoiceAction({
      payoutId: "po_1",
    });

    expect(result?.serverError).toBe(
      "Retry failed: the self-billed invoice could not be issued. Check Stripe and try again.",
    );
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ payoutId: "po_1" }),
      "Retry: self-billed invoice issuance failed again",
    );
  });
});
