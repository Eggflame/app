import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { WorkRow } from "@/features/creator-app/work";
import { WorkTable } from "./work-table";

const sampleRows: WorkRow[] = [
  {
    id: "li_1",
    campaignName: "Vectorbase 2.0 launch",
    brandName: "Vectorbase",
    deliverable: "Short LinkedIn carousel",
    deadline: new Date("2026-11-18T00:00:00.000Z"),
    isOverdue: true,
    amount: { amount: 200000, currency: "EUR" },
    status: { kind: "processing" },
  },
  {
    id: "li_2",
    campaignName: "Spring launch",
    brandName: "Acme",
    deliverable: "YouTube integration",
    deadline: new Date("2026-10-10T00:00:00.000Z"),
    isOverdue: false,
    amount: { amount: 400000, currency: "EUR" },
    status: {
      kind: "paid",
      paidAt: new Date("2026-10-15T00:00:00.000Z"),
      invoicePdf: "https://example.com/inv.pdf",
    },
  },
];

describe("WorkTable", () => {
  it("renders stacked mobile list rows with amount, status, and deadline", () => {
    const html = renderToString(<WorkTable rows={sampleRows} locale="en-US" />);

    const mobileList =
      html.match(/<ul[^>]*md:hidden[^>]*>.*?<\/ul>/)?.[0] ?? "";
    expect(mobileList).toContain("Vectorbase 2.0 launch");
    expect(mobileList).toContain("Vectorbase");
    expect(mobileList).toContain("Short LinkedIn carousel");
    expect(mobileList).toContain("Nov 18, 2026");
    expect(mobileList).toContain("overdue");
    expect(mobileList).toContain("€2,000.00");
    expect(mobileList).toContain("Processing");
    expect(mobileList).toContain("€4,000.00");
    expect(mobileList).toContain("Paid");
    expect(mobileList).toContain("min-h-9");
    expect(mobileList).toContain("https://example.com/inv.pdf");
  });

  it("keeps the desktop table hidden below md", () => {
    const html = renderToString(<WorkTable rows={sampleRows} locale="en-US" />);

    expect(html).toMatch(/<div class="hidden overflow-x-auto md:block"><table/);
  });
});
