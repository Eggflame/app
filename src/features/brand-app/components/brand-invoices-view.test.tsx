import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BrandInvoicesView } from "./brand-invoices-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const sampleRow = {
  id: "inv_1",
  number: "EGG-0042",
  campaignId: "cmp_1",
  campaignName: "Vectorbase 2.0 launch",
  issuedAt: new Date("2026-11-06T00:00:00.000Z"),
  dueDate: new Date("2026-11-20T00:00:00.000Z"),
  status: "overdue" as const,
  isOverdue: true,
  isUnpaid: true,
  amountDueCents: 1850000,
  currency: "EUR",
  hostedUrl: "https://invoice.stripe.com/i/1",
};

describe("BrandInvoicesView", () => {
  it("scrolls the table sideways inside its own box, campaign first", () => {
    const html = renderToString(
      <BrandInvoicesView
        rows={[sampleRow]}
        unpaidTotals={[{ currency: "EUR", totalCents: 1850000 }]}
        defaultCurrency="EUR"
        locale="en-US"
      />,
    );
    const firstCell = html.match(/<td[^>]*>.*?<\/td>/)?.[0] ?? "";
    expect(firstCell).toContain("Vectorbase 2.0 launch");
    expect(html).toContain("EGG-0042");
    expect(html).toMatch(/data-slot="table-container"[^>]*overflow-x-auto/);
  });

  it("lists campaign, status, number, due date, amount and Pay invoice below 1024px, and hides the table there", () => {
    const html = renderToString(
      <BrandInvoicesView
        rows={[sampleRow]}
        unpaidTotals={[{ currency: "EUR", totalCents: 1850000 }]}
        defaultCurrency="EUR"
        locale="en-US"
      />,
    );

    const phoneList = html.match(/<ul[^>]*lg:hidden[^>]*>.*?<\/ul>/)?.[0] ?? "";
    expect(phoneList).toContain("Vectorbase 2.0 launch");
    expect(phoneList).toContain('href="/brand/campaigns/cmp_1"');
    expect(phoneList).toMatch(/overdue/i);
    expect(phoneList).toContain("€18,500.00");
    expect(phoneList).toContain("Pay invoice");
    expect(phoneList).toContain("EGG-0042");
    expect(phoneList).toContain("Nov 20");
    expect(phoneList).toContain("text-destructive");
    expect(html).toMatch(/class="[^"]*max-lg:hidden[^"]*"[^>]*>.*<table/);
  });

  it("shows only the table empty state when there are no invoices", () => {
    const html = renderToString(
      <BrandInvoicesView
        rows={[]}
        unpaidTotals={[]}
        defaultCurrency="EUR"
        locale="en-US"
      />,
    );

    expect(html).not.toContain("<ul");
    expect(html).not.toContain("max-lg:hidden");
    expect(html).toContain("No invoices yet");
  });
});
