import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { asCents, type Cents } from "@/lib/money";
import { basePayout, makeInvoice, makeSettlementRow } from "./fixtures";
import { NextActionCard } from "./next-action-card";
import type { InvoiceSummary, SettlementRow } from "./types";

vi.mock("@/features/invoices/actions", () => ({}));
vi.mock(
  "@/features/self-billed-invoices/components/admin/retry-button",
  () => ({}),
);
vi.mock("./settlement-actions-provider", () => ({
  useSettlementActions: () => ({}),
}));

const paid = (overrides: Partial<InvoiceSummary> = {}) =>
  makeInvoice({
    stripeInvoiceStatus: "paid",
    currency: "eur",
    ...overrides,
  });

const approved = (overrides: Partial<SettlementRow> = {}) =>
  makeSettlementRow({
    invoicePaid: true,
    invoiceAdjusted: true,
    ...overrides,
  });

const released = (
  amountCents: Cents,
  amountReversed: Cents | null,
  id: string,
) =>
  makeSettlementRow({
    lineItemId: `li_${id}`,
    creatorOrganizationId: `org_${id}`,
    amountCents,
    invoicePaid: true,
    payout: {
      ...basePayout,
      id: `po_${id}`,
      transferId: `tr_${id}`,
      transferAmount: amountCents,
      transferAmountReversed: amountReversed,
      selfBilling: "issued",
    },
  });

function card(invoice: InvoiceSummary, rows: SettlementRow[]) {
  return renderToString(
    <NextActionCard
      campaign={{
        id: "camp_1",
        name: "Launch",
        status: "active",
        currency: "eur",
        brandId: "brand_1",
        platformFeeAmount: asCents(0),
      }}
      locked={false}
      brandName="Acme"
      invoice={invoice}
      invoiceTotal={asCents(30_000)}
      rows={rows}
      availableBalanceCents={null}
      stripeBalanceUrl="https://dashboard.stripe.com/balance"
      previousInvoices={[]}
    />,
  ).replace(/<!-- -->/g, "");
}

describe("NextActionCard", () => {
  it("the payouts-blocked card names the refunded or credited amount and links to the blocked payout", () => {
    const html = card(
      paid({ amountRefunded: asCents(500), amountCredited: asCents(1_000) }),
      [approved()],
    );
    expect(html).toContain("€5.00 refunded");
    expect(html).toContain("€10.00 credited");
    expect(html).toContain('href="/admin/payouts/po_1"');
  });

  it("the payouts-blocked card offers no Release button", () => {
    const html = card(paid({ amountCredited: asCents(1_000) }), [approved()]);
    expect(html).toContain("Payout blocked");
    expect(html).not.toContain("<button");
  });

  it("approve-deliverables on an adjusted invoice does not say approving releases the transfer", () => {
    const html = card(paid({ amountCredited: asCents(1_000) }), [
      approved({
        payoutMode: "auto",
        deliverable: { id: "del_1", status: "pending" },
      }),
    ]);
    expect(html).toContain("Approve 1 deliverable");
    expect(html).not.toContain("releases their transfer");
    expect(html).toContain("Approving does not release a payout");
  });

  it("waiting-on-payment with a credit note on the open invoice does not say payouts release on payment", () => {
    const html = card(
      makeInvoice({ currency: "eur", amountCredited: asCents(1_000) }),
      [makeSettlementRow({ invoiceAdjusted: true })],
    );
    expect(html).toContain("Waiting on Acme");
    expect(html).not.toContain("release as soon as");
    expect(html).toContain("€10.00 credited");
  });

  it('a fully reversed transfer is not counted in "paid to"', () => {
    const html = card(paid(), [
      released(asCents(10_000), null, "a"),
      released(asCents(20_000), asCents(20_000), "b"),
    ]);
    expect(html).toContain("€100.00 paid to 1 creator.");
  });

  it('a partly reversed transfer is counted once in "paid to" at its line amount', () => {
    const row = released(asCents(20_000), asCents(5_000), "a");
    const withVat = {
      ...row,
      payout: row.payout && { ...row.payout, transferAmount: asCents(24_200) },
    };
    const html = card(paid(), [withVat]);
    expect(html).toContain("€200.00 paid to 1 creator.");
  });

  it("a campaign whose only transfer is fully reversed does not say Fully settled; it says the payout was reversed", () => {
    const html = card(paid(), [
      released(asCents(20_000), asCents(20_000), "a"),
    ]);
    expect(html).not.toContain("Fully settled");
    expect(html).toContain("Payout reversed");
    expect(html).not.toContain("paid to");
  });

  it('mixed rows: one released and one blocked payout is payouts-blocked, and "paid to" counts only the released one', () => {
    const html = card(paid({ amountCredited: asCents(1_000) }), [
      released(asCents(10_000), null, "a"),
      approved({ amountCents: asCents(20_000) }),
    ]);
    expect(html).toContain("Payout blocked");
    expect(html).toContain("€100.00 paid to 1 creator.");
  });

  it("all payouts released, then a refund: the settled card shows the refunded amount", () => {
    const html = card(paid({ amountRefunded: asCents(500) }), [
      released(asCents(10_000), null, "a"),
    ]);
    expect(html).toContain("Fully settled");
    expect(html).toContain("€5.00 refunded");
  });
});
