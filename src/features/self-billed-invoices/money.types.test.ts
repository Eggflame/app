import { expectTypeOf, it } from "vitest";
import type { Cents, Major } from "@/lib/money";
import { stripeInvoiceTaxCents } from "@/lib/stripe";
import type { SelfBilledInvoiceStripeFields } from "./db";
import type { IssueSelfBilledInvoiceInput } from "./issue";
import type { createBuyerInvoiceItem } from "./stripe";

type LineItemAmount = IssueSelfBilledInvoiceInput["lineItem"]["amountCents"];
type BuyerInvoiceItemAmount = Parameters<
  typeof createBuyerInvoiceItem
>[0]["lineItem"]["amountCents"];

it("a major-unit number cannot be passed where cents are expected", () => {
  expectTypeOf<LineItemAmount>().toEqualTypeOf<Cents>();
  expectTypeOf<BuyerInvoiceItemAmount>().toEqualTypeOf<Cents>();
  expectTypeOf<Major>().not.toExtend<LineItemAmount>();
  expectTypeOf<number>().not.toExtend<BuyerInvoiceItemAmount>();
  expectTypeOf<
    SelfBilledInvoiceStripeFields["stripeInvoiceAmount"]
  >().toEqualTypeOf<Cents | null>();
  expectTypeOf<
    SelfBilledInvoiceStripeFields["stripeInvoiceTax"]
  >().toEqualTypeOf<Cents | null>();
  expectTypeOf(stripeInvoiceTaxCents).returns.toEqualTypeOf<Cents>();
});
