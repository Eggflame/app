import { expectTypeOf, it } from "vitest";
import type { BrandInvoiceSource } from "@/features/brand-app/invoices";
import type { deriveOpenInvoicesSummary } from "@/features/brands/db";
import type { BuildSettlementRowInput } from "@/features/campaigns/components/admin/campaign-settlement/build-settlement-row";
import type {
  invoiceLineFromLineItem,
  invoiceTotalLimitMessage,
} from "@/features/campaigns/invoice-totals";
import type { DeriveWaitingOnInput } from "@/features/campaigns/waiting-on";
import type { deriveOwedByCreator } from "@/features/creators/db";
import type { setPayoutCreatorSettlement } from "@/features/payouts/db";
import type { payoutDisplayStatus } from "@/features/payouts/display-status";
import type {
  isInvoiceRefundedOrCredited,
  ReleasablePayoutGateInput,
} from "@/features/payouts/eligibility";
import type { isTransferFullyReversed } from "@/features/payouts/transfer-state";
import type { asCents, Cents, Major } from "@/lib/money";

type Gate = ReleasablePayoutGateInput;
type GateInvoice = NonNullable<Gate["invoice"]>;
type Adjustments = NonNullable<
  Parameters<typeof isInvoiceRefundedOrCredited>[0]
>;
type Transfer = Parameters<typeof isTransferFullyReversed>[0];
type DisplayFacts = Parameters<typeof payoutDisplayStatus>[0];
type InvoiceLineInput = Parameters<typeof invoiceLineFromLineItem>[0];
type LimitInput = Parameters<typeof invoiceTotalLimitMessage>[0];
type SettlementPayout = NonNullable<BuildSettlementRowInput["payout"]>;
type WaitingOnInvoice = NonNullable<DeriveWaitingOnInput["invoice"]>;
type OpenInvoice = Parameters<typeof deriveOpenInvoicesSummary>[0][number];
type OwedLineItem = NonNullable<
  Parameters<typeof deriveOwedByCreator>[0][number]["lineItem"]
>;
type Settlement = Parameters<typeof setPayoutCreatorSettlement>[1];

it("a plain number cannot be passed where an input takes cents", () => {
  expectTypeOf<number>().not.toExtend<BuildSettlementRowInput["amountCents"]>();
  expectTypeOf<number>().not.toExtend<SettlementPayout["transferAmount"]>();
  expectTypeOf<number>().not.toExtend<
    BuildSettlementRowInput["invoiceAmountRefunded"]
  >();
  expectTypeOf<number>().not.toExtend<
    NonNullable<Gate["lineItem"]>["amount"]
  >();
  expectTypeOf<number>().not.toExtend<GateInvoice["amountRefunded"]>();
  expectTypeOf<Major>().not.toExtend<GateInvoice["amountCredited"]>();
  expectTypeOf<number>().not.toExtend<Adjustments["amountRefunded"]>();
  expectTypeOf<number>().not.toExtend<Transfer["stripeTransferAmount"]>();
  expectTypeOf<Major>().not.toExtend<Transfer["transferAmountReversed"]>();
  expectTypeOf<number>().not.toExtend<DisplayFacts["transferAmount"]>();
  expectTypeOf<number>().not.toExtend<InvoiceLineInput["amount"]>();
  expectTypeOf<Major>().not.toExtend<InvoiceLineInput["amount"]>();
  expectTypeOf<number>().not.toExtend<LimitInput["platformFeeAmount"]>();
  expectTypeOf<number>().not.toExtend<
    DeriveWaitingOnInput["lineItems"][number]["amount"]
  >();
  expectTypeOf<number>().not.toExtend<WaitingOnInvoice["amountRefunded"]>();
  expectTypeOf<number>().not.toExtend<
    BrandInvoiceSource["stripeInvoiceAmountDue"]
  >();
  expectTypeOf<number>().not.toExtend<OpenInvoice["stripeInvoiceAmountPaid"]>();
  expectTypeOf<number>().not.toExtend<OwedLineItem["amount"]>();
  expectTypeOf<number>().not.toExtend<Settlement["creatorCurrencyAmount"]>();
  expectTypeOf<Cents>().toExtend<InvoiceLineInput["amount"]>();
});

it("the cents marker refuses a value that is already cents or major units", () => {
  expectTypeOf<Cents>().not.toExtend<Parameters<typeof asCents>[0]>();
  expectTypeOf<Major>().not.toExtend<Parameters<typeof asCents>[0]>();
  expectTypeOf<number>().toExtend<Parameters<typeof asCents>[0]>();
});
