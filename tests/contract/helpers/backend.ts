import { randomBytes } from "node:crypto";
import type { StripeBackend } from "../../fakes/differential/scenarios";
import { topUpAvailableBalance } from "./balance";
import { createTransferableAccount } from "./connect";
import { contractMetadata, runId, stripe } from "./context";
import { createCustomer } from "./customer";
import {
  chargeOfInvoice,
  createDraftInvoice,
  DEFAULT_CURRENCY,
  finalizeAndPay,
  trackInvoice,
} from "./invoice";

/** The scenarios' Stripe when it is the sandbox: every object is tagged and cleaned up. */
export function sandboxBackend(): StripeBackend {
  return {
    stripe,
    metadata: contractMetadata,
    customer: async () => (await createCustomer()).id,
    transferableAccount: async () => (await createTransferableAccount()).id,
    async paidCharge(amount) {
      const customer = await createCustomer();
      const draft = await createDraftInvoice({
        customer: customer.id,
        items: [{ amount, description: "Differential charge" }],
      });
      await finalizeAndPay(draft.id, customer.id);
      return (await chargeOfInvoice(draft.id)).id;
    },
    async convertedCharge(amount) {
      const customer = await createCustomer();
      const draft = await createDraftInvoice({
        customer: customer.id,
        currency: "gbp",
        items: [{ amount, description: "Differential converted charge" }],
      });
      await finalizeAndPay(draft.id, customer.id);
      return (await chargeOfInvoice(draft.id)).id;
    },
    async reverseTransfer(transfer, amount) {
      await stripe.transfers.createReversal(transfer, { amount });
    },
    async topUp(amount) {
      await topUpAvailableBalance(amount, DEFAULT_CURRENCY);
    },
    trackInvoice,
    key: (label) =>
      `contract-${runId}-${label}-${randomBytes(4).toString("hex")}`,
  };
}
