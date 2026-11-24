import { describe, expect, it } from "vitest";
import { createBrandInvoicesColumns } from "./brand-invoices-columns";

const columns = createBrandInvoicesColumns({
  showCurrencyCode: false,
  locale: "en-US",
});

function columnId(column: (typeof columns)[number]) {
  return column.id ?? ("accessorKey" in column ? column.accessorKey : "");
}

describe("brand invoices columns", () => {
  it("sizes every column so a fixed layout never collapses one to zero", () => {
    for (const column of columns) {
      expect(column.size, String(columnId(column))).toBeGreaterThan(0);
    }
  });

  it("leads with the campaign, the column people look for", () => {
    expect(columnId(columns[0])).toBe("campaignName");
  });
});
