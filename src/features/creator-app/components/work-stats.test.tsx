import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { formatTotalLines, WorkStats } from "./work-stats";

describe("WorkStats", () => {
  it("gives each currency its own line and never truncates money", () => {
    const html = renderToString(
      <WorkStats
        currency="EUR"
        locale="en-US"
        summary={{
          inProgress: {
            count: 3,
            totals: [
              { amount: 1_370_000, currency: "EUR" },
              { amount: 987_650, currency: "USD" },
            ],
          },
          paidOut: {
            count: 2,
            totals: [{ amount: 125_000_000, currency: "CHF" }],
          },
        }}
      />,
    );
    expect(html).not.toContain("truncate");
    expect(html).not.toContain(" + ");
    expect(html).toContain("€13,700.00");
    expect(html).toContain("$9,876.50");
    expect(html).toContain("1,250,000.00");
    expect(html).toContain("grid-cols-1");
  });

  it("shows a zero in the creator's currency when nothing is due", () => {
    expect(formatTotalLines([], "EUR", "en-US")).toEqual(["€0.00"]);
  });
});
