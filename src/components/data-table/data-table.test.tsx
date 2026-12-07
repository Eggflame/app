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
  { id: "2", name: "Beta Launch", status: "Draft", created: "Dec 2" },
];

function Harness(props: Omit<Parameters<typeof DataTable<Row>>[0], "table">) {
  const table = useTable({
    features: dataTableFeatures,
    data,
    columns,
    getRowId: (row) => row.id,
  });
  return <DataTable table={table} {...props} />;
}

describe("DataTable on a phone", () => {
  const html = renderToString(<Harness />);

  it("hides opted-in columns below md in the header and every row", () => {
    const hidden = html.match(/<(?:th|td)[^>]*max-md:hidden[^>]*>[^<]*/g);
    expect(hidden).toHaveLength(3);
    expect(
      hidden?.every(
        (cell) => cell.includes("Created") || cell.includes("Dec "),
      ),
    ).toBe(true);
  });

  it("keeps the other columns visible", () => {
    const cells = html.match(/<(?:th|td)[^>]*>[^<]*/g) ?? [];
    const visible = cells.filter((cell) => !cell.includes("max-md:hidden"));
    expect(visible.some((cell) => cell.includes("Acme Launch"))).toBe(true);
    expect(visible.some((cell) => cell.includes("Active"))).toBe(true);
  });

  it("sizes a column by its mobile size below md and its size from md up", () => {
    expect(html).toContain("--col-w:250px");
    expect(html).toContain("--col-w-m:120px");
    expect(html).toMatch(/<th[^>]*w-\(--col-w-m\) md:w-\(--col-w\)/);
  });

  it("applies the table minimum width from md up only", () => {
    expect(html).toContain("md:min-w-(--table-min-w)");
    expect(html).toContain("--table-min-w:580px");
    expect(html).not.toMatch(/<table[^>]*style="[^"]*(?<!-)min-width/);
  });
});

describe("DataTable rows and the keyboard", () => {
  const focusableRows = (html: string) =>
    html.match(/<tr[^>]*tabindex="0"[^>]*>.*?<\/tr>/g) ?? [];

  it("makes no row a tab stop without a row click", () => {
    expect(focusableRows(renderToString(<Harness />))).toHaveLength(0);
  });

  it("makes each clickable row a tab stop", () => {
    const html = renderToString(<Harness onRowClick={() => {}} />);
    expect(focusableRows(html)).toHaveLength(2);
  });

  it("skips rows that cannot open", () => {
    const html = renderToString(
      <Harness
        onRowClick={() => {}}
        isRowClickable={(row) => row.original.status === "Active"}
      />,
    );
    const rows = focusableRows(html);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("Acme Launch");
  });
});
