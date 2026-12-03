import { describe, expect, it } from "vitest";
import { contractMetadata, stripe } from "./helpers/context";
import { createCustomer } from "./helpers/customer";
import {
  createDraftInvoice,
  DEFAULT_CURRENCY,
  trackInvoice,
} from "./helpers/invoice";

async function lineDescriptions(invoiceId: string) {
  const invoice = await stripe.invoices.retrieve(invoiceId, {
    expand: ["lines"],
  });
  return invoice.lines.data.map((line) => line.description).sort();
}

async function createPendingItem(customer: string, description: string) {
  const item = await stripe.invoiceItems.create({
    customer,
    currency: DEFAULT_CURRENCY,
    amount: 500,
    description,
    metadata: contractMetadata,
  });
  console.info(`pending invoice item ${item.id} (${description})`);
  return item;
}

describe("pending invoice items on a shared customer", () => {
  it("sweeps every pending item into the next invoice that includes them", async () => {
    const customer = await createCustomer();
    await createPendingItem(customer.id, "pending-a");
    await createPendingItem(customer.id, "pending-b");

    const swept = await stripe.invoices.create({
      customer: customer.id,
      currency: DEFAULT_CURRENCY,
      pending_invoice_items_behavior: "include",
      metadata: contractMetadata,
    });
    trackInvoice(swept.id);
    console.info(`invoice ${swept.id}`);

    expect(await lineDescriptions(swept.id)).toEqual([
      "pending-a",
      "pending-b",
    ]);
  });

  it("keeps an item created with invoice on that draft only", async () => {
    const customer = await createCustomer();
    const first = await createDraftInvoice({
      customer: customer.id,
      items: [{ amount: 700, description: "attached-to-first" }],
    });
    await createPendingItem(customer.id, "pending-stray");

    const second = await stripe.invoices.create({
      customer: customer.id,
      currency: DEFAULT_CURRENCY,
      pending_invoice_items_behavior: "include",
      metadata: contractMetadata,
    });
    trackInvoice(second.id);
    console.info(`invoice ${second.id}`);

    expect(await lineDescriptions(first.id)).toEqual(["attached-to-first"]);
    expect(await lineDescriptions(second.id)).toEqual(["pending-stray"]);
  });
});
