import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PayoutRow } from "@/features/creator-app/work";
import { PayoutsTable } from "./payouts-table";

const sampleRows: PayoutRow[] = [
  {
    id: "pay_1",
    paidAt: new Date("2026-11-12T00:00:00.000Z"),
    campaignName: "Vectorbase 2.0 launch",
    brandName: "Vectorbase",
    amount: { amount: 400000, currency: "EUR" },
    invoicePdf: "https://example.com/payout-1.pdf",
  },
];

describe("PayoutsTable", () => {
  it("renders stacked mobile list rows with amount, date, and a 36px Invoice link", () => {
    const html = renderToString(
      <PayoutsTable rows={sampleRows} locale="en-US" />,
    );

    const mobileList =
      html.match(/<ul[^>]*lg:hidden[^>]*>.*?<\/ul>/)?.[0] ?? "";
    expect(mobileList).toContain("Vectorbase 2.0 launch");
    expect(mobileList).toContain("Vectorbase");
    expect(mobileList).toContain("€4,000.00");
    expect(mobileList).toContain("Nov 12, 2026");
    expect(mobileList).toContain("https://example.com/payout-1.pdf");
    expect(mobileList).toContain("min-h-9");
  });

  it("keeps the desktop table hidden below 1024px, with the amount last", () => {
    const html = renderToString(
      <PayoutsTable rows={sampleRows} locale="en-US" />,
    );

    expect(html).toMatch(/<div class="hidden overflow-x-auto lg:block"><table/);
    const heads = [...html.matchAll(/<th\b[^>]*>(.*?)<\/th>/g)].map(
      (m) => m[1],
    );
    expect(heads).toEqual([
      "Campaign",
      "Paid",
      "Self-billed invoice",
      "Amount",
    ]);
  });
});
