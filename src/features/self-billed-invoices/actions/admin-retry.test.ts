import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action", () => {
  class ActionError extends Error {}
  const ctx = {
    user: { id: "usr_admin", email: "admin@eggflame.com", role: "admin" },
    session: { id: "ses_1", activeOrganizationId: "org_platform" },
    platform: { id: "plat_1", organizationId: "org_platform" },
  };
  type Handler = (args: {
    parsedInput: never;
    ctx: typeof ctx;
  }) => Promise<unknown>;
  const client = {
    inputSchema: (schema: { parse: (input: unknown) => unknown }) => ({
      action: (handler: Handler) => async (input: unknown) => {
        let parsedInput: unknown;
        try {
          parsedInput = schema.parse(input);
        } catch (error) {
          return { validationErrors: error };
        }
        try {
          return {
            data: await handler({ parsedInput: parsedInput as never, ctx }),
          };
        } catch (error) {
          if (error instanceof ActionError) {
            return { serverError: error.message };
          }
          throw error;
        }
      },
    }),
  };
  return {
    ActionError,
    actionClient: client,
    sessionActionClient: client,
    adminActionClient: client,
  };
});

vi.mock("@/lib/prisma", () => ({
  db: { payout: { findUnique: vi.fn() } },
}));

vi.mock("@/features/self-billed-invoices/issue-for-payout", () => ({
  issueForPayout: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions/admin-retry";
import { issueForPayout } from "@/features/self-billed-invoices/issue-for-payout";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

function setPayout(
  payout: {
    selfBillingStatus: "pending" | "issued" | "failed";
    stripeTransferId: string | null;
  } | null,
) {
  vi.mocked(db.payout.findUnique).mockResolvedValue(payout as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  setPayout({ selfBillingStatus: "failed", stripeTransferId: "tr_1" });
  vi.mocked(issueForPayout).mockResolvedValue({} as never);
});

describe("adminRetrySelfBilledInvoiceAction", () => {
  it("rejects an empty payout id at the schema boundary", async () => {
    const result = await adminRetrySelfBilledInvoiceAction({ payoutId: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(db.payout.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown payout", async () => {
    setPayout(null);

    const result = await adminRetrySelfBilledInvoiceAction({
      payoutId: "po_x",
    });

    expect(result?.serverError).toBe("Payout not found");
    expect(issueForPayout).not.toHaveBeenCalled();
  });

  it("refuses a payout without a successful Transfer", async () => {
    setPayout({ selfBillingStatus: "failed", stripeTransferId: null });

    const result = await adminRetrySelfBilledInvoiceAction({
      payoutId: "po_1",
    });

    expect(result?.serverError).toBe(
      "Cannot retry: this payout has no successful Transfer yet",
    );
    expect(issueForPayout).not.toHaveBeenCalled();
  });

  it.each([
    "pending",
    "issued",
  ] as const)("refuses a payout whose self-billing status is %s", async (status) => {
    setPayout({ selfBillingStatus: status, stripeTransferId: "tr_1" });

    const result = await adminRetrySelfBilledInvoiceAction({
      payoutId: "po_1",
    });

    expect(result?.serverError).toBe(
      `Cannot retry: self-billing status is "${status}", not "failed"`,
    );
    expect(issueForPayout).not.toHaveBeenCalled();
  });

  it("delegates issuance to issueForPayout and reports issued", async () => {
    const result = await adminRetrySelfBilledInvoiceAction({
      payoutId: "po_1",
    });

    expect(result?.data).toEqual({ payoutId: "po_1", status: "issued" });
    expect(db.payout.findUnique).toHaveBeenCalledWith({
      where: { id: "po_1" },
      select: { selfBillingStatus: true, stripeTransferId: true },
    });
    expect(issueForPayout).toHaveBeenCalledWith({ payoutId: "po_1" });
  });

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
