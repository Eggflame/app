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
  it("gives every column a width or a floor so a fixed layout never collapses one to zero", () => {
    for (const column of columns) {
      expect(
        column.size ?? column.minSize,
        String(columnId(column)),
      ).toBeGreaterThan(0);
    }
  });

  it("fits the content width of a 1024px screen", () => {
    const width = columns.reduce(
      (total, column) => total + (column.size ?? column.minSize ?? 0),
      0,
    );
    expect(width).toBeLessThanOrEqual(1024 - 240 - 80);
  });

  it("puts money last, before the action", () => {
    expect(columns.map(columnId)).toEqual([
      "campaignName",
      "status",
      "dueDate",
      "amountDueCents",
      "actions",
    ]);
  });

  it("leads with the campaign, the column people look for", () => {
    expect(columnId(columns[0])).toBe("campaignName");
  });
});
