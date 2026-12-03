import { describe, expect, it } from "vitest";
import { contractMetadata, stripe } from "./helpers/context";
import { createCustomer } from "./helpers/customer";
import { DEFAULT_CURRENCY, trackInvoice } from "./helpers/invoice";

async function createDraft(
  customer: string,
  behavior: "include" | "exclude",
  idempotencyKey?: string,
) {
  const invoice = await stripe.invoices.create(
    {
      customer,
      currency: DEFAULT_CURRENCY,
      collection_method: "send_invoice",
      days_until_due: 30,
      auto_advance: false,
      pending_invoice_items_behavior: behavior,
      metadata: contractMetadata,
    },
    idempotencyKey ? { idempotencyKey } : undefined,
  );
  trackInvoice(invoice.id);
  console.info(`invoice ${invoice.id}`);
  return invoice;
}

async function createItem(
  customer: string,
  amount: number,
  invoice?: string,
  idempotencyKey?: string,
) {
  const item = await stripe.invoiceItems.create(
    {
      customer,
      invoice,
      currency: DEFAULT_CURRENCY,
      amount,
      metadata: contractMetadata,
    },
    idempotencyKey ? { idempotencyKey } : undefined,
  );
  console.info(`invoice item ${item.id} (${amount})`);
  return item;
}

async function lineAmounts(invoiceId: string) {
  const invoice = await stripe.invoices.retrieve(invoiceId, {
    expand: ["lines"],
  });
  return invoice.lines.data.map((line) => line.amount).sort();
}

describe("self-billed issuance for one creator", () => {
  it("merges items when floating items are created before the drafts (old flow)", async () => {
    const customer = await createCustomer();
    await createItem(customer.id, 1000);
    await createItem(customer.id, 2500);

    const first = await createDraft(customer.id, "include");
    const second = await createDraft(customer.id, "include");

    expect(await lineAmounts(first.id)).toEqual([1000, 2500]);
    expect(await lineAmounts(second.id)).toEqual([]);
  });

  it("keeps interleaved payouts isolated when drafts come first (new flow)", async () => {
    const customer = await createCustomer();
    const draftA = await createDraft(customer.id, "exclude");
    const draftB = await createDraft(customer.id, "exclude");
    await createItem(customer.id, 1000, draftA.id);
    await createItem(customer.id, 2500, draftB.id);

    expect(await lineAmounts(draftA.id)).toEqual([1000]);
    expect(await lineAmounts(draftB.id)).toEqual([2500]);
    expect((await stripe.invoices.retrieve(draftA.id)).amount_due).toBe(1000);
    expect((await stripe.invoices.retrieve(draftB.id)).amount_due).toBe(2500);
  });

  it("does not sweep a floating item into an excluded draft", async () => {
    const customer = await createCustomer();
    await createItem(customer.id, 700);
    const draft = await createDraft(customer.id, "exclude");
    await createItem(customer.id, 1000, draft.id);

    expect(await lineAmounts(draft.id)).toEqual([1000]);
  });

  it("replays the same draft and item when a retry reuses the idempotency keys", async () => {
    const customer = await createCustomer();
    const tag = `contract-${Date.now()}`;
    const draftKey = `${tag}-invoice`;
    const itemKey = `${tag}-invoice-item`;

    const draft = await createDraft(customer.id, "exclude", draftKey);
    const item = await createItem(customer.id, 1000, draft.id, itemKey);
    const draftRetry = await createDraft(customer.id, "exclude", draftKey);
    const itemRetry = await createItem(
      customer.id,
      1000,
      draftRetry.id,
      itemKey,
    );

    expect(draftRetry.id).toBe(draft.id);
    expect(itemRetry.id).toBe(item.id);
    expect(await lineAmounts(draft.id)).toEqual([1000]);
  });
});
