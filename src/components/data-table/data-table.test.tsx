import { useTable } from "@tanstack/react-table";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type ColumnDef, dataTableFeatures } from "@/lib/table-features";
import { DataTable } from "./data-table";

type Row = { id: string; name: string; status: string; created: string };

const columns: ColumnDef<Row>[] = [
  { id: "name", accessorKey: "name", header: "Name", minSize: 200 },
  {
    id: "status",
    accessorKey: "status",
    header: "Status",
    size: 250,
    meta: { mobileSize: 120 },
  },
  {
    id: "created",
    accessorKey: "created",
    header: "Created",
    size: 130,
    meta: { hideOnMobile: true },
  },
];

const data: Row[] = [
  { id: "1", name: "Acme Launch", status: "Active", created: "Dec 1" },
];

function Harness() {
  const table = useTable({
    features: dataTableFeatures,
    data,
    columns,
    getRowId: (row) => row.id,
  });
  return <DataTable table={table} />;
}

describe("DataTable in a narrow container", () => {
  const html = renderToString(<Harness />);

  it("hides opted-in columns below 40rem in the header and every row", () => {
    const hidden = html.match(
      /<(?:th|td)[^>]*@max-\[40rem\]:hidden[^>]*>[^<]*/g,
    );
    expect(hidden).toHaveLength(2);
    expect(
      hidden?.every(
        (cell) => cell.includes("Created") || cell.includes("Dec 1"),
      ),
    ).toBe(true);
  });

  it("keeps the other columns visible", () => {
    const cells = html.match(/<(?:th|td)[^>]*>[^<]*/g) ?? [];
    const visible = cells.filter(
      (cell) => !cell.includes("@max-[40rem]:hidden"),
    );
    expect(visible.some((cell) => cell.includes("Acme Launch"))).toBe(true);
    expect(visible.some((cell) => cell.includes("Active"))).toBe(true);
  });

  it("sizes a column by its mobile size below 40rem and its size from 40rem up", () => {
    expect(html).toContain("--col-w:250px");
    expect(html).toContain("--col-w-m:120px");
    expect(html).toMatch(
      /<th[^>]*w-\(--col-w-m\) @min-\[40rem\]:w-\(--col-w\)/,
    );
  });

  it("applies the table minimum width from 40rem up only", () => {
    expect(html).toContain("@min-[40rem]:min-w-(--table-min-w)");
    expect(html).toContain("--table-min-w:580px");
    expect(html).not.toMatch(/<table[^>]*style="[^"]*(?<!-)min-width/);
  });

  it("keeps a narrow minimum width from the columns it shows below 40rem", () => {
    expect(html).toContain("--table-min-w-m:216px");
    expect(html).toMatch(/<table[^>]*class="[^"]*min-w-\(--table-min-w-m\)/);
  });

  it("tightens cell padding below 40rem", () => {
    expect(html).toMatch(
      /<table[^>]*@max-\[40rem\]:\[&amp;_td,&amp;_th\]:px-2/,
    );
  });
});
