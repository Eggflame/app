import { describe, expect, it } from "vitest";
import { getFixedTableMinWidth } from "@/lib/data-table";
import { selectCellLabel } from "@/test/helpers";
import { createDeliverableColumns } from "./deliverables-columns";
import { makeSettlementRow } from "./fixtures";

const SIDEBAR = 240;
const PAGE_PADDING = 48;
const RAIL = 304;
const RAIL_GAP = 32;

function columns(selectable: boolean) {
  return createDeliverableColumns({
    campaignStatus: "active",
    currency: "EUR",
    selectable,
    locked: false,
  });
}

describe("createDeliverableColumns", () => {
  it("groups creator with deliverable and status with the approve action", () => {
    expect(columns(true).map((column) => column.id)).toEqual([
      "select",
      "creator",
      "deadline",
      "link",
      "amount",
      "deliverableStatus",
    ]);
  });

  it("fits beside the rail on a 1280px screen without scrolling", () => {
    const available = 1280 - SIDEBAR - PAGE_PADDING - RAIL - RAIL_GAP;
    expect(getFixedTableMinWidth(columns(true))).toBeLessThanOrEqual(available);
  });

  it("names each row checkbox after its creator and deliverable", () => {
    const row = makeSettlementRow({
      creatorName: "Priya Raman",
      brief: "Reel",
    });
    expect(selectCellLabel(columns(true)[0], row)).toBe(
      "Select Priya Raman: Reel",
    );
  });

  it("leaves out an empty brief", () => {
    const row = makeSettlementRow({ creatorName: "Priya Raman", brief: " " });
    expect(selectCellLabel(columns(true)[0], row)).toBe("Select Priya Raman");
  });
});
