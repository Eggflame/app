import { expectTypeOf, it } from "vitest";
import type { Cents, Major } from "@/lib/money";
import type { EnrichedInvoice, updateInvoiceAdjustments } from "./db";
import type { OutstandingInvoicesSummary } from "./outstanding";
import type { extractStripeInvoiceFields } from "./stripe";

type Adjustments = Parameters<typeof updateInvoiceAdjustments>[1];
type StripeFields = ReturnType<typeof extractStripeInvoiceFields>;

it("a major-unit number cannot be passed where cents are expected", () => {
  expectTypeOf<number>().not.toExtend<EnrichedInvoice["amountDue"]>();
  expectTypeOf<number>().not.toExtend<EnrichedInvoice["amountPaid"]>();
  expectTypeOf<number>().not.toExtend<EnrichedInvoice["taxCents"]>();
  expectTypeOf<Major>().not.toExtend<
    EnrichedInvoice["lineItems"][number]["amountCents"]
  >();
  expectTypeOf<number>().not.toExtend<Adjustments["amountRefunded"]>();
  expectTypeOf<Major>().not.toExtend<Adjustments["amountCredited"]>();
  expectTypeOf<StripeFields["stripeInvoiceAmountDue"]>().toEqualTypeOf<Cents>();
  expectTypeOf<
    StripeFields["stripeInvoiceAmountPaid"]
  >().toEqualTypeOf<Cents>();
  expectTypeOf<OutstandingInvoicesSummary["total"]>().toEqualTypeOf<Cents>();
});
