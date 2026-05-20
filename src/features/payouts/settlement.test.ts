import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe", () => ({
  stripe: {
    balanceTransactions: {
      retrieve: vi.fn(),
    },
  },
}));

import { stripe } from "@/lib/stripe";
import { readCreatorSettlement } from "./settlement";

function buildTransfer(
  destination_payment: Stripe.Transfer["destination_payment"],
): Stripe.Transfer {
  return {
    id: "tr_123",
    destination_payment,
  } as unknown as Stripe.Transfer;
}

describe("readCreatorSettlement", () => {
  it("returns the EUR amount unchanged for EUR-account creators (no FX)", async () => {
    const dest = {
      id: "py_eur",
      amount: 9_200,
      currency: "eur",
      balance_transaction: null,
    } as unknown as Stripe.Charge;

    const out = await readCreatorSettlement({
      transfer: buildTransfer(dest),
      stripeAccountId: "acct_eur",
    });

    expect(out).toEqual({
      creatorAmountCents: 9_200,
      creatorCurrency: "eur",
      exchangeRate: 1,
    });
  });

  it("reads USD landed amount + exchange rate from an inline balance transaction", async () => {
    const bt = {
      amount: 9_936,
      currency: "usd",
      exchange_rate: 1.08,
    } as unknown as Stripe.BalanceTransaction;
    const dest = {
      id: "py_usd",
      amount: 9_936,
      currency: "usd",
      balance_transaction: bt,
    } as unknown as Stripe.Charge;

    const out = await readCreatorSettlement({
      transfer: buildTransfer(dest),
      stripeAccountId: "acct_usd",
    });

    expect(out).toEqual({
      creatorAmountCents: 9_936,
      creatorCurrency: "usd",
      exchangeRate: 1.08,
    });
  });

  it("retrieves the balance transaction by id on the connected account when not expanded", async () => {
    vi.mocked(stripe.balanceTransactions.retrieve).mockResolvedValueOnce({
      amount: 9_936,
      currency: "usd",
      exchange_rate: 1.08,
    } as unknown as Stripe.Response<Stripe.BalanceTransaction>);

    const dest = {
      id: "py_usd",
      amount: 9_936,
      currency: "usd",
      balance_transaction: "txn_abc",
    } as unknown as Stripe.Charge;

    const out = await readCreatorSettlement({
      transfer: buildTransfer(dest),
      stripeAccountId: "acct_usd",
    });

    expect(stripe.balanceTransactions.retrieve).toHaveBeenCalledWith(
      "txn_abc",
      undefined,
      { stripeAccount: "acct_usd" },
    );
    expect(out.exchangeRate).toBe(1.08);
  });

  it("throws when destination_payment is missing (caller must expand)", async () => {
    await expect(
      readCreatorSettlement({
        transfer: buildTransfer(null),
        stripeAccountId: "acct_x",
      }),
    ).rejects.toThrow(/destination_payment/);
  });

  it("throws when destination_payment is an unexpanded id", async () => {
    await expect(
      readCreatorSettlement({
        transfer: buildTransfer("py_unexpanded" as unknown as Stripe.Charge),
        stripeAccountId: "acct_x",
      }),
    ).rejects.toThrow(/destination_payment/);
  });
});
