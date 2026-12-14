import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PayoutDetailBody } from "./payout-detail-body";

vi.mock(
  "@/features/self-billed-invoices/components/admin/retry-button",
  () => ({
    RetrySelfBilledInvoiceButton: () => "Retry self-billed invoice",
  }),
);
vi.mock("@/features/payouts/components/admin/link-transfer-form", () => ({
  LinkTransferForm: () => null,
}));

function failedPayout(transferAmountReversed: number) {
  return {
    id: "po_1",
    currency: "eur",
    selfBillingStatus: "failed",
    stripeTransferId: "tr_1",
    stripeTransferAmount: 50_000,
    transferAmountReversed,
    stripeTransferCurrency: "usd",
    stripeTransferCreatedAt: null,
    creatorCurrency: "usd",
    creatorCurrencyAmount: 54_000,
    selfBilledInvoice: null,
    lineItem: {
      id: "li_1",
      description: "Reel",
      amount: 50_000,
      creator: null,
    },
    campaign: {
      id: "cmp_1",
      name: "Campaign",
      currency: "eur",
      platformFeeAmount: 0,
      brand: { billingAddress: null, organization: { name: "Brand" } },
      invoices: [],
      lineItems: [],
    },
  };
}

function render(transferAmountReversed: number) {
  return renderToString(
    <PayoutDetailBody
      payout={failedPayout(transferAmountReversed) as never}
      locale="en-US"
      creatorCurrencyEstimate={null}
    />,
  ).replace(/<!-- -->/g, "");
}

describe("PayoutDetailBody", () => {
  it("offers Retry and shows the credited amount while the transfer stands", () => {
    const html = render(0);

    expect(html).toContain("Retry self-billed invoice");
    expect(html).toContain("Credited to creator");
  });

  it("the payout detail page shows no Retry and no 'Credited to creator' for a fully reversed payout", () => {
    const html = render(50_000);

    expect(html).not.toContain("Retry self-billed invoice");
    expect(html).not.toContain("Credited to creator");
    expect(html).toContain("Transfer reversed. No self-billed invoice is due.");
  });
});
