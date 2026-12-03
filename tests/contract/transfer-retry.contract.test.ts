import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { findTransferForPayout } from "@/features/payouts/stripe";
import { isDeterministicRefusal } from "@/features/payouts/transfer-refusal";
import { topUpAvailableBalance } from "./helpers/balance";
import { createTransferableAccount } from "./helpers/connect";
import { stripe } from "./helpers/context";
import { DEFAULT_CURRENCY } from "./helpers/invoice";
import { tryTransfer } from "./helpers/transfer";

const AMOUNT = 1000;

const suffix = () => randomBytes(6).toString("hex");

describe("transfer retry safety", () => {
  it("finds a transfer tagged with the payout id and ignores other payouts", async () => {
    const account = await createTransferableAccount();
    await topUpAvailableBalance(AMOUNT * 2, DEFAULT_CURRENCY);
    const payoutId = `po_contract_${suffix()}`;

    const created = await tryTransfer({
      amount: AMOUNT,
      currency: DEFAULT_CURRENCY,
      destination: account.id,
      idempotencyKey: `contract-${suffix()}`,
      metadata: { payout_id: payoutId },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const found = await findTransferForPayout(
      {
        destination: account.id,
        payoutId,
        attemptedAt: new Date(created.transfer.created * 1000),
      },
      stripe,
    );
    expect(found?.id).toBe(created.transfer.id);
    expect(found?.metadata.payout_id).toBe(payoutId);
    expect(typeof found?.destination_payment).toBe("object");

    const other = await findTransferForPayout(
      {
        destination: account.id,
        payoutId: `po_contract_${suffix()}`,
        attemptedAt: new Date(created.transfer.created * 1000),
      },
      stripe,
    );
    expect(other).toBeNull();
  });

  it("refuses a transfer to a missing destination as a deterministic refusal and accepts a retry on a new key", async () => {
    const account = await createTransferableAccount();
    await topUpAvailableBalance(AMOUNT * 2, DEFAULT_CURRENCY);
    const payoutId = `po_contract_${suffix()}`;
    const key = `contract-${suffix()}`;
    const request = {
      amount: AMOUNT,
      currency: DEFAULT_CURRENCY,
      metadata: { payout_id: payoutId },
    };

    const refused = await tryTransfer({
      ...request,
      destination: "acct_doesnotexist",
      idempotencyKey: key,
    });
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    console.info(
      `refusal type=${refused.error.type} status=${refused.error.statusCode} code=${refused.error.code}`,
    );
    expect(isDeterministicRefusal(refused.error)).toBe(true);

    const replayed = await tryTransfer({
      ...request,
      destination: "acct_doesnotexist",
      idempotencyKey: key,
    });
    expect(replayed.ok).toBe(false);
    if (!replayed.ok) {
      console.info(
        `same key replay: idempotent-replayed=${replayed.error.headers?.["idempotent-replayed"]}`,
      );
    }

    const retried = await tryTransfer({
      ...request,
      destination: account.id,
      idempotencyKey: `${key}-retry-1`,
    });
    expect(retried.ok).toBe(true);
    if (!retried.ok) return;
    expect(retried.transfer.destination).toBe(account.id);
    expect(retried.transfer.metadata.payout_id).toBe(payoutId);
  });
});
