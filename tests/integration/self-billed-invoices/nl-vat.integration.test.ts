import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { stripe, stripeInvoiceTaxCents } from "@/lib/stripe";
import {
  activeCampaign,
  createdTransfers,
  payBrandInvoice,
} from "../payouts/scenario";
import { fake } from "../stripe";
import { selfBilledInvoices } from "./scenario";

const NL_VAT_CREATOR = { taxCountry: "NL", taxIdTypes: ["nl_kvk", "nl_vat"] };

describe("invariant: an NL VAT self-billed invoice equals its transfer to the cent", () => {
  it("whatever amount a converted brand payment lands the transfer on", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 100, max: 2_000_000 }),
        fc.integer({ min: 100, max: 2_000_000 }),
        async (lineAmount, receivedCents) => {
          await fake.client.setBalance([
            { amount: 1_000_000_000, currency: "eur" },
          ]);
          const { creator, payoutIds, stripeInvoiceId, totalCents } =
            await activeCampaign({
              currency: "GBP",
              lineAmounts: [lineAmount],
              creator: NL_VAT_CREATOR,
            });
          await payBrandInvoice(stripeInvoiceId, {
            settledAmountCents: receivedCents,
            settledCurrency: "eur",
            exchangeRate: receivedCents / totalCents,
          });

          const released = await adminReleaseSinglePayoutAction({
            payoutId: payoutIds[0],
          });
          expect(released).toEqual({
            data: expect.objectContaining({ payoutId: payoutIds[0] }),
          });

          const [transfer] = createdTransfers(payoutIds[0]);
          const [stored] = selfBilledInvoices(payoutIds[0]);
          const invoice = await stripe.invoices.retrieve(
            stored.id,
            {},
            {
              stripeAccount: creator.stripeAccountId,
            },
          );
          const tax = stripeInvoiceTaxCents(invoice);

          expect(invoice.total).toBe(transfer.amount);
          expect((invoice.total_excluding_tax ?? 0) + tax).toBe(invoice.total);
          expect(tax).toBeGreaterThan(0);
        },
      ),
      { numRuns: 30 },
    );
  }, 300_000);
});
