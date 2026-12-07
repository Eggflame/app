import { describe, expect, it } from "vitest";
import { getFixedTableMinWidth } from "@/lib/data-table";
import { selectCellLabel } from "@/test/helpers";
import {
  createDeliverableColumns,
  createHeldSignOffRank,
} from "./deliverables-columns";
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

describe("createHeldSignOffRank", () => {
  const row = (status: "pending" | "approved") =>
    makeSettlementRow({
      deliverable: { ...makeSettlementRow({}).deliverable, status } as never,
    });

  it("keeps an approved row's rank until the user re-sorts", () => {
    const held = createHeldSignOffRank();
    held.sync([{ id: "deliverableStatus", desc: false }]);
    expect(held.rank(row("pending"))).toBe(0);

    held.sync([{ id: "deliverableStatus", desc: false }]);
    expect(held.rank(row("approved"))).toBe(0);

    held.sync([{ id: "deliverableStatus", desc: true }]);
    expect(held.rank(row("approved"))).toBe(1);
  });
});
