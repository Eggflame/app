import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BrandInvoicesView } from "./brand-invoices-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

describe("BrandInvoicesView", () => {
  it("scrolls the table sideways inside its own box, campaign first", () => {
    const html = renderToString(
      <BrandInvoicesView
        rows={[
          {
            id: "inv_1",
            number: "EGG-0042",
            campaignId: "cmp_1",
            campaignName: "Vectorbase 2.0 launch",
            issuedAt: new Date("2026-11-06T00:00:00.000Z"),
            dueDate: new Date("2026-11-20T00:00:00.000Z"),
            status: "overdue",
            isOverdue: true,
            isUnpaid: true,
            amountDueCents: 1850000,
            currency: "EUR",
            hostedUrl: "https://invoice.stripe.com/i/1",
          },
        ]}
        unpaidTotals={[{ currency: "EUR", totalCents: 1850000 }]}
        defaultCurrency="EUR"
        locale="en-US"
      />,
    );
    const firstCell = html.match(/<td[^>]*>.*?<\/td>/)?.[0] ?? "";
    expect(firstCell).toContain("Vectorbase 2.0 launch");
    expect(html).toMatch(/data-slot="table-container"[^>]*overflow-x-auto/);
  });
});
