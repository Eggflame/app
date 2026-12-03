import { describe, expect, it } from "vitest";
import { stripe } from "./helpers/context";
import { createCustomer } from "./helpers/customer";
import { createDraftInvoice } from "./helpers/invoice";

async function createFinalizedInvoice() {
  const customer = await createCustomer();
  const draft = await createDraftInvoice({
    customer: customer.id,
    items: [{ amount: 1_000, description: "activation-guard" }],
  });
  const finalized = await stripe.invoices.finalizeInvoice(draft.id, {
    auto_advance: false,
  });
  console.info(`invoice ${finalized.id} finalized`);
  return { draft, finalized };
}

describe("activation guards on a live Stripe invoice", () => {
  it("reads open, not draft, once the invoice is finalized", async () => {
    const { draft } = await createFinalizedInvoice();
    expect(draft.status).toBe("draft");

    const live = await stripe.invoices.retrieve(draft.id);

    expect(live.status).toBe("open");
  });

  it("voids a just-finalized invoice and leaves it void", async () => {
    const { finalized } = await createFinalizedInvoice();

    const voided = await stripe.invoices.voidInvoice(
      finalized.id,
      {},
      { idempotencyKey: `contract-void-${finalized.id}` },
    );
    console.info(`invoice ${voided.id} status ${voided.status}`);

    expect(voided.status).toBe("void");
    expect((await stripe.invoices.retrieve(finalized.id)).status).toBe("void");
  });
});
