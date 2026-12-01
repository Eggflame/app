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

const LONG_NAME =
  "Benachrichtigungseinstellungen_Kampagne_2026_FINAL_v12_approved";

describe("WorkTable", () => {
  it("renders stacked list rows with amount, status, and deadline below 1024px", () => {
    const html = renderToString(<WorkTable rows={sampleRows} locale="en-US" />);

    const mobileList =
      html.match(/<ul[^>]*lg:hidden[^>]*>.*?<\/ul>/)?.[0] ?? "";
    expect(mobileList).toContain("Vectorbase 2.0 launch");
    expect(mobileList).toContain("Vectorbase");
    expect(mobileList).toContain("Short LinkedIn carousel");
    expect(mobileList).toContain("Nov 18, 2026");
    expect(mobileList).toMatch(/overdue/i);
    expect(mobileList).toContain("€2,000.00");
    expect(mobileList).toContain("Processing");
    expect(mobileList).toContain("€4,000.00");
    expect(mobileList).toContain("Paid");
    expect(mobileList).toContain("https://example.com/inv.pdf");
  });

  it("labels the deadline on a card, where no column header exists", () => {
    const html = renderToString(<WorkTable rows={sampleRows} locale="en-US" />);
    const mobileList =
      html.match(/<ul[^>]*lg:hidden[^>]*>.*?<\/ul>/)?.[0] ?? "";
    expect(mobileList.replace(/<[^>]+>/g, "")).toContain("Due Nov 18, 2026");
  });

  it("wraps a long name instead of letting it cover the amount", () => {
    const html = renderToString(
      <WorkTable
        rows={[{ ...sampleRows[0], campaignName: LONG_NAME }]}
        locale="en-US"
      />,
    );
    const nameSpans = [
      ...html.matchAll(/<span class="([^"]*)"[^>]*>Benachrichtigungs/g),
    ];
    expect(nameSpans).toHaveLength(2);
    for (const [, className] of nameSpans) {
      expect(className).toContain("wrap-anywhere");
      expect(className).not.toContain("truncate");
    }
  });

  it("puts the amount last and merges the paid date into the status", () => {
    const html = renderToString(<WorkTable rows={sampleRows} locale="en-US" />);
    const heads = [...html.matchAll(/<th\b[^>]*>(.*?)<\/th>/g)].map(
      (m) => m[1],
    );
    expect(heads).toEqual([
      "Campaign",
      "Deliverable",
      "Deadline",
      "Status",
      "Amount",
    ]);
  });
});
