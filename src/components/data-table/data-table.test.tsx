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

describe("DataTable on a phone", () => {
  const html = renderToString(<Harness />);

  it("hides opted-in columns below md in the header and every row", () => {
    const hidden = html.match(/<(?:th|td)[^>]*max-md:hidden[^>]*>[^<]*/g);
    expect(hidden).toHaveLength(2);
    expect(
      hidden?.every(
        (cell) => cell.includes("Created") || cell.includes("Dec 1"),
      ),
    ).toBe(true);
  });

  it("keeps the other columns visible", () => {
    const cells = html.match(/<(?:th|td)[^>]*>[^<]*/g) ?? [];
    const visible = cells.filter((cell) => !cell.includes("max-md:hidden"));
    expect(visible.some((cell) => cell.includes("Acme Launch"))).toBe(true);
    expect(visible.some((cell) => cell.includes("Active"))).toBe(true);
  });
});
