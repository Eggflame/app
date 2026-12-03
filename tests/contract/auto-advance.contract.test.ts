import { describe, expect, it } from "vitest";
import "./helpers/context";
import { createCustomer } from "./helpers/customer";
import { createDraftInvoice } from "./helpers/invoice";

describe("draft invoice auto_advance", () => {
  it("has no automatic finalization time when auto_advance is false", async () => {
    const customer = await createCustomer();
    const invoice = await createDraftInvoice({
      customer: customer.id,
      items: [{ amount: 1000, description: "Contract item" }],
      autoAdvance: false,
    });

    expect(invoice.status).toBe("draft");
    expect(invoice.auto_advance).toBe(false);
    expect(invoice.automatically_finalizes_at ?? null).toBeNull();
  });

  it("sets an automatic finalization time when auto_advance is true", async () => {
    const customer = await createCustomer();
    const invoice = await createDraftInvoice({
      customer: customer.id,
      items: [{ amount: 1000, description: "Contract item" }],
      autoAdvance: true,
    });

    expect(invoice.status).toBe("draft");
    expect(invoice.auto_advance).toBe(true);
    expect(invoice.automatically_finalizes_at).toEqual(expect.any(Number));
    const secondsAhead =
      (invoice.automatically_finalizes_at ?? 0) - invoice.created;
    console.info(
      `automatically_finalizes_at is ${secondsAhead}s after creation`,
    );
    expect(secondsAhead).toBeGreaterThan(0);
  });
});
