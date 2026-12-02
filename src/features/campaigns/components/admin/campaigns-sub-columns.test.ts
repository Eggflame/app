import { describe, expect, it } from "vitest";
import type { DataTableRow } from "@/lib/table-features";
import { type CampaignRow, createColumns } from "./campaigns-sub-columns";

const statusColumn = createColumns("Brand").find(
  (column) => column.id === "status",
);

function rowOf(status: string, archived: boolean) {
  const original: CampaignRow = {
    id: "c1",
    name: "Campaign",
    status,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    archived,
  };
  return { original } as DataTableRow<CampaignRow>;
}

function matches(row: DataTableRow<CampaignRow>, selected: string[]) {
  const filterFn = statusColumn?.filterFn;
  if (typeof filterFn !== "function") throw new Error("no status filterFn");
  return filterFn(row, "status", selected, () => undefined);
}

describe("campaign sub-table status filter", () => {
  it("offers Archived as a status option", () => {
    expect(statusColumn?.meta?.options).toContainEqual({
      label: "Archived",
      value: "archived",
    });
  });

  it("shows an archived campaign only when Archived is selected", () => {
    const archived = rowOf("completed", true);
    expect(matches(archived, ["archived"])).toBe(true);
    expect(matches(archived, ["completed"])).toBe(false);
  });
});
