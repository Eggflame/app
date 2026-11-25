import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BrandInvoicesView } from "./brand-invoices-view";

const mobileState = vi.hoisted(() => ({ value: false }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => mobileState.value,
}));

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
  beforeEach(() => {
    mobileState.value = false;
  });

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

  it("hides secondary columns on mobile while keeping campaign, status, amount, and Pay invoice visible", () => {
    mobileState.value = true;
    const html = renderToString(
      <BrandInvoicesView
        rows={[sampleRow]}
        unpaidTotals={[{ currency: "EUR", totalCents: 1850000 }]}
        defaultCurrency="EUR"
        locale="en-US"
      />,
    );

    const headers = [...html.matchAll(/<th[^>]*>(.*?)<\/th>/g)].map(
      (m) => m[1],
    );
    expect(headers).toHaveLength(2);
    expect(html).not.toContain("EGG-0042");
    expect(html).not.toContain(">Issued<");
    expect(html).not.toContain(">Due<");
    expect(html).toContain("Vectorbase 2.0 launch");
    expect(html).toContain("overdue");
    expect(html).toContain("€18,500.00");
    expect(html).toContain("Pay invoice");

    const firstHeader = html.match(/<th[^>]*>/)?.[0] ?? "";
    expect(firstHeader).not.toContain("width:");
  });
});
