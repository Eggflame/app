import { describe, expect, it } from "vitest";
import {
  syncInvoiceFromStripe,
  syncInvoiceFromStripeQuietly,
} from "@/features/invoices/sync";
import { STRIPE_ROUTES } from "../../fakes";
import { activeCampaign } from "../payouts/scenario";
import { fake } from "../stripe";
import { invoiceRow } from "./scenario";

describe("refreshing a brand invoice when its page loads", () => {
  it("returns the row corrected from Stripe", async () => {
    const scenario = await activeCampaign({ lineAmounts: [30_000] });
    await fake.client.payInvoice(scenario.stripeInvoiceId);

    const synced = await syncInvoiceFromStripeQuietly(scenario.stripeInvoiceId);

    expect(synced).toMatchObject({
      stripeInvoiceStatus: "paid",
      stripeInvoiceAmountPaid: 30_000,
    });
    expect(await invoiceRow(scenario.stripeInvoiceId)).toMatchObject({
      stripeInvoiceStatus: "paid",
    });
  });

  it("keeps the stored row and returns null when Stripe cannot be read", async () => {
    const scenario = await activeCampaign({ lineAmounts: [30_000] });
    const before = await invoiceRow(scenario.stripeInvoiceId);
    await fake.client.failNext(STRIPE_ROUTES.getInvoice, { status: 400 });

    const synced = await syncInvoiceFromStripeQuietly(scenario.stripeInvoiceId);

    expect(synced).toBeNull();
    expect(await invoiceRow(scenario.stripeInvoiceId)).toEqual(before);
  });

  it("fails with a plain message, not Stripe's, when a strict sync cannot read Stripe", async () => {
    const scenario = await activeCampaign({ lineAmounts: [30_000] });
    const before = await invoiceRow(scenario.stripeInvoiceId);
    await fake.client.failNext(STRIPE_ROUTES.getInvoice, { status: 400 });

    await expect(
      syncInvoiceFromStripe(scenario.stripeInvoiceId),
    ).rejects.toThrow(/^Failed to retrieve invoice from Stripe$/);
    expect(await invoiceRow(scenario.stripeInvoiceId)).toEqual(before);
  });

  it("returns null for an invoice the app does not hold", async () => {
    expect(await syncInvoiceFromStripeQuietly("in_not_ours")).toBeNull();
    expect(fake.services.requests()).toEqual([]);
  });
});
