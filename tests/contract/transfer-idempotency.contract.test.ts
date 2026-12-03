import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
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

const withoutRequestId = (message: string) =>
  message.replace(/^\[req_\w+\]\s*/, "");
const OVER_CAP_AMOUNT = 1500;

describe("transfer idempotency", () => {
  it("replays a refusal on the same key and rejects other parameters on it", async () => {
    const customer = await createCustomer();
    const draft = await createDraftInvoice({
      customer: customer.id,
      items: [{ amount: CHARGE_AMOUNT, description: "Contract item" }],
    });
    await finalizeAndPay(draft.id, customer.id);
    const charge = await chargeOfInvoice(draft.id);
    const account = await createTransferableAccount();
    const idempotencyKey = `contract-${randomBytes(6).toString("hex")}`;
    const request = {
      amount: OVER_CAP_AMOUNT,
      currency: DEFAULT_CURRENCY,
      destination: account.id,
      sourceTransaction: charge.id,
      idempotencyKey,
    };

    const first = await tryTransfer(request);
    expect(first.ok).toBe(false);
    if (first.ok) return;
    expect(first.error.headers?.["idempotent-replayed"]).toBeUndefined();

    const replay = await tryTransfer(request);
    expect(replay.ok).toBe(false);
    if (replay.ok) return;
    expect(replay.error.headers?.["idempotent-replayed"]).toBe("true");
    expect(replay.error.code).toBe(first.error.code);
    expect(withoutRequestId(replay.error.message)).toBe(
      withoutRequestId(first.error.message),
    );

    const changed = await tryTransfer({
      ...request,
      amount: OVER_CAP_AMOUNT + 1,
    });
    expect(changed.ok).toBe(false);
    if (changed.ok) return;
    expect(changed.error.rawType).toBe("idempotency_error");
    expect(changed.error.type).toBe("StripeIdempotencyError");
  });
});
