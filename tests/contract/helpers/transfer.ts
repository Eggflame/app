import Stripe from "stripe";
import { contractMetadata, stripe } from "./context";

export type TransferInput = {
  amount: number;
  currency: string;
  destination: string;
  sourceTransaction?: string;
  idempotencyKey?: string;
  metadata?: Record<string, string>;
};

export type TransferOutcome =
  | { ok: true; transfer: Stripe.Transfer }
  | { ok: false; error: Stripe.errors.StripeError };

export async function tryTransfer(
  input: TransferInput,
): Promise<TransferOutcome> {
  try {
    const transfer = await stripe.transfers.create(
      {
        amount: input.amount,
        currency: input.currency,
        destination: input.destination,
        source_transaction: input.sourceTransaction,
        metadata: { ...contractMetadata, ...input.metadata },
      },
      input.idempotencyKey
        ? { idempotencyKey: input.idempotencyKey }
        : undefined,
    );
    console.info(`transfer ${transfer.id} ${input.amount} ${input.currency}`);
    return { ok: true, transfer };
  } catch (error) {
    if (error instanceof Stripe.errors.StripeError) {
      console.info(
        `transfer refused: type=${error.type} code=${error.code} status=${error.statusCode} message=${error.message}`,
      );
      return { ok: false, error };
    }
    throw error;
  }
}
