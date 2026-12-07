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

function Harness({
  rows = data,
  sorting = [],
  ...props
}: Omit<Parameters<typeof DataTable<Row>>[0], "table"> & {
  rows?: Row[];
  sorting?: { id: string; desc: boolean }[];
}) {
  const table = useTable({
    features: dataTableFeatures,
    data: rows,
    columns,
    getRowId: (row) => row.id,
    initialState: { sorting },
  });
  return <DataTable table={table} {...props} />;
}

describe("DataTable in a narrow container", () => {
  const html = renderToString(<Harness />);

  it("hides opted-in columns below 40rem in the header and every row", () => {
    const hidden = html.match(
      /<(?:th|td)[^>]*@max-\[40rem\]:hidden[^>]*>[^<]*/g,
    );
    expect(hidden).toHaveLength(3);
    expect(
      hidden?.every(
        (cell) => cell.includes("Created") || cell.includes("Dec "),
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
    expect(html).toContain("--table-min-w-m:196px");
    expect(html).toMatch(/<table[^>]*class="[^"]*min-w-\(--table-min-w-m\)/);
  });

  it("tightens cell padding below 40rem", () => {
    expect(html).toMatch(
      /<table[^>]*@max-\[40rem\]:\[&amp;_td,&amp;_th\]:px-2/,
    );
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

describe("DataTable with zero rows", () => {
  it("shows the empty state without a header", () => {
    const html = renderToString(
      <Harness rows={[]} emptyState={{ message: "No rows yet" }} />,
    );
    expect(html).toContain("No rows yet");
    expect(html).not.toContain("<th");
  });
});

describe("DataTable sort state", () => {
  const sortedHeaders = (sorting: { id: string; desc: boolean }[]) =>
    renderToString(<Harness sorting={sorting} />).match(
      /<th[^>]*aria-sort="[^"]*"[^>]*>[^<]*/g,
    ) ?? [];

  it("sets aria-sort on the sorted column only", () => {
    const ascending = sortedHeaders([{ id: "name", desc: false }]);
    expect(ascending).toHaveLength(1);
    expect(ascending[0]).toContain('aria-sort="ascending"');
    expect(ascending[0]).toMatch(/>Name$/);

    const descending = sortedHeaders([{ id: "status", desc: true }]);
    expect(descending).toHaveLength(1);
    expect(descending[0]).toContain('aria-sort="descending"');
    expect(descending[0]).toMatch(/>Status$/);
  });

  it("marks only the first sort column when two columns sort", () => {
    const headers = sortedHeaders([
      { id: "status", desc: false },
      { id: "name", desc: true },
    ]);
    expect(headers).toHaveLength(1);
    expect(headers[0]).toMatch(/>Status$/);
  });

  it("sets no aria-sort on an unsorted table", () => {
    expect(sortedHeaders([])).toHaveLength(0);
  });
});
