import { describe, expect, it } from "vitest";
import { topUpAvailableBalance } from "./helpers/balance";
import { createTransferableAccount } from "./helpers/connect";
import "./helpers/context";
import { createCustomer } from "./helpers/customer";
import {
  chargeOfInvoice,
  createDraftInvoice,
  DEFAULT_CURRENCY,
  finalizeAndPay,
} from "./helpers/invoice";
import { tryTransfer } from "./helpers/transfer";

const CHARGE_AMOUNT = 1000;
const OVER_CAP_AMOUNT = 1500;

describe("transfer from a card charge", () => {
  it("refuses a transfer above the charge when source_transaction is set, and accepts it without", async () => {
    const customer = await createCustomer();
    const draft = await createDraftInvoice({
      customer: customer.id,
      items: [{ amount: CHARGE_AMOUNT, description: "Contract item" }],
    });
    const paid = await finalizeAndPay(draft.id, customer.id);
    expect(paid.status).toBe("paid");
    expect(paid.amount_paid).toBe(CHARGE_AMOUNT);

    const charge = await chargeOfInvoice(draft.id);
    console.info(`charge ${charge.id} amount ${charge.amount}`);
    expect(charge.amount).toBe(CHARGE_AMOUNT);

    const account = await createTransferableAccount();
    await topUpAvailableBalance(OVER_CAP_AMOUNT * 2, DEFAULT_CURRENCY);

    const capped = await tryTransfer({
      amount: OVER_CAP_AMOUNT,
      currency: DEFAULT_CURRENCY,
      destination: account.id,
      sourceTransaction: charge.id,
    });
    expect(capped.ok).toBe(false);
    if (capped.ok) return;
    expect(capped.error.type).toBe("StripeInvalidRequestError");
    expect(capped.error.statusCode).toBe(400);
    expect(capped.error.code).toBeUndefined();
    expect(capped.error.message).toMatch(/must not exceed the source amount/i);

    const uncapped = await tryTransfer({
      amount: OVER_CAP_AMOUNT,
      currency: DEFAULT_CURRENCY,
      destination: account.id,
    });
    expect(uncapped.ok).toBe(true);
    if (!uncapped.ok) return;
    expect(uncapped.transfer.amount).toBe(OVER_CAP_AMOUNT);
    expect(uncapped.transfer.destination).toBe(account.id);
  });
});
