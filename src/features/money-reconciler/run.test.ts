import { beforeEach, describe, expect, it, vi } from "vitest";
import { calledPrismaMethods, db } from "@/lib/__mocks__/prisma";
import { calledStripeMethods } from "@/lib/__mocks__/stripe";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";
import { EXIT_MISMATCH, EXIT_OK, EXIT_REFUSED, runReconciler } from "./run";

vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");

const WRITE_METHOD = /create|update|delete|upsert|void|finalize|pay|send|del/i;

const campaign = {
  id: "c1",
  createdAt: new Date("2026-01-01"),
  invoices: [
    {
      stripeInvoiceId: "in_1",
      stripeInvoiceStatus: "paid",
      stripeInvoiceAmountDue: 1000,
      stripeInvoiceAmountPaid: 1000,
      stripeInvoiceCurrency: "eur",
    },
  ],
  payouts: [
    {
      id: "po_1",
      stripeTransferId: "tr_1",
      stripeTransferAmount: 500,
      stripeTransferCurrency: "eur",
      lineItem: { creator: { stripeAccountId: "acct_1" } },
      selfBilledInvoice: {
        stripeInvoiceId: "in_sb",
        stripeAccountId: "acct_1",
      },
    },
  ],
};

const empty = { data: [], has_more: false };

function stubStripe(refunds: { id: string; amount: number; status: string }[]) {
  resolve(stripe.invoices.retrieve, {
    id: "in_1",
    status: "paid",
    amount_due: 1000,
    amount_paid: 1000,
    currency: "eur",
    metadata: { payout_id: "po_1" },
  } as never);
  vi.mocked(stripe.invoicePayments.list).mockResolvedValue({
    data: [{ payment: { payment_intent: "pi_1" } }],
    has_more: false,
  } as never);
  vi.mocked(stripe.charges.list).mockResolvedValue(empty as never);
  vi.mocked(stripe.refunds.list).mockResolvedValue({
    data: refunds,
    has_more: false,
  } as never);
  vi.mocked(stripe.creditNotes.list).mockResolvedValue(empty as never);
  vi.mocked(stripe.transfers.retrieve).mockResolvedValue({
    id: "tr_1",
    amount: 500,
    currency: "eur",
    destination: "acct_1",
    amount_reversed: 0,
    metadata: { payout_id: "po_1", campaign_id: "c1" },
  } as never);
  vi.mocked(stripe.transfers.list).mockResolvedValue(empty as never);
  vi.mocked(stripe.invoices.list).mockResolvedValue(empty as never);
}

const run = async (argv: string[] = [], env = {}) => {
  const lines: string[] = [];
  const code = await runReconciler({
    argv,
    env,
    write: (line) => lines.push(line),
  });
  return { code, lines };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(db.campaign.findMany).mockResolvedValue([campaign] as never);
});

describe("runReconciler", () => {
  it("only calls read methods on Prisma and Stripe", async () => {
    stubStripe([{ id: "re_1", amount: 300, status: "succeeded" }]);

    await run();

    const called = [...calledPrismaMethods(), ...calledStripeMethods()];
    expect(called.length).toBeGreaterThan(0);
    const writes = called.filter((name) =>
      WRITE_METHOD.test(name.split(".").at(-1) ?? ""),
    );
    expect(writes).toEqual([]);
  });

  it("exits 0 and counts zero mismatches when both sides agree", async () => {
    stubStripe([]);

    const { code, lines } = await run();

    expect(code).toBe(EXIT_OK);
    expect(lines).toEqual(["0 mismatches across 1 campaigns checked"]);
  });

  it("prints one line per mismatch, a summary, and exits 1", async () => {
    stubStripe([{ id: "re_1", amount: 300, status: "succeeded" }]);

    const { code, lines } = await run();

    expect(code).toBe(EXIT_MISMATCH);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("campaign c1 refund_unrecorded re_1");
    expect(lines[1]).toBe("1 mismatches across 1 campaigns checked");
  });

  it("prints JSON with --json", async () => {
    stubStripe([{ id: "re_1", amount: 300, status: "succeeded" }]);

    const { lines } = await run(["--json"]);

    expect(JSON.parse(lines[0] ?? "")).toMatchObject({
      campaigns: 1,
      mismatches: [{ kind: "refund_unrecorded", entityId: "re_1" }],
    });
  });

  it("limits the query to one campaign with --campaign", async () => {
    stubStripe([]);

    await run(["--campaign", "c1"]);

    expect(db.campaign.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "c1" } }),
    );
  });

  it("refuses a live key without --confirm-live and touches nothing", async () => {
    const { code, lines } = await run([], { STRIPE_API_KEY: "sk_live_abc" });

    expect(code).toBe(EXIT_REFUSED);
    expect(lines[0]).toContain("explicit operator approval");
    expect(db.campaign.findMany).not.toHaveBeenCalled();
  });

  it("refuses a restricted live key too", async () => {
    const { code } = await run([], { STRIPE_API_KEY: "rk_live_abc" });
    expect(code).toBe(EXIT_REFUSED);
  });

  it("runs against a live key with --confirm-live", async () => {
    stubStripe([]);

    const { code } = await run(["--confirm-live"], {
      STRIPE_API_KEY: "sk_live_abc",
    });

    expect(code).toBe(EXIT_OK);
  });
});
