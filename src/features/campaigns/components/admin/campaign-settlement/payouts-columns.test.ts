import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { selectCellLabel } from "@/test/helpers";
import {
  failedPayout,
  makeSettlementRow,
  reversedFailedPayout,
} from "./fixtures";
import {
  createPayoutColumns,
  releaseGate,
  rowMenuItems,
} from "./payouts-columns";

describe("releaseGate", () => {
  it.each([
    [null, { eligible: true }],
    [
      "This campaign is cancelled. Payouts can't be released.",
      {
        eligible: false,
        reason: "This campaign is cancelled. Payouts can't be released.",
      },
    ],
  ])(
    "with release lock %s gates a releasable payout to %o",
    (releaseLock, expected) => {
      const row = makeSettlementRow({ invoicePaid: true, eligible: true });

      expect(releaseGate(row, releaseLock)).toEqual(expected);
    },
  );
});

describe("rowMenuItems", () => {
  it("offers Retry for a failed self-billed invoice on a standing transfer", () => {
    const row = makeSettlementRow({ payout: failedPayout });
    expect(rowMenuItems(row, null).showRetry).toBe(true);
  });

  it("the payouts row menu offers no Retry for a fully reversed payout", () => {
    const row = makeSettlementRow({ payout: reversedFailedPayout });
    expect(rowMenuItems(row, null).showRetry).toBe(false);
  });
});

describe("createPayoutColumns", () => {
  it("names each row checkbox after its creator and deliverable", () => {
    const [select] = createPayoutColumns({
      currency: "EUR",
      selectable: true,
      releaseLock: null,
    });
    const row = makeSettlementRow({
      creatorName: "Priya Raman",
      brief: "Reel",
    });
    expect(selectCellLabel(select, row)).toBe(
      "Select payout to Priya Raman: Reel",
    );
    expect(selectCellLabel(select, { ...row, brief: "" })).toBe(
      "Select payout to Priya Raman",
    );
  });

  it("shows the line item under the creator name", () => {
    const columns = createPayoutColumns({
      currency: "EUR",
      selectable: false,
      releaseLock: null,
    });
    const creator = columns.find((column) => column.id === "creator");
    if (typeof creator?.cell !== "function") throw new Error("no creator cell");
    const original = makeSettlementRow({
      creatorName: "Priya Raman",
      brief: "Reel",
    });
    const cell = creator.cell({ row: { original } } as never);

    expect(renderToString(createElement("div", null, cell))).toContain("Reel");
  });

  it("sorts and names the row menu by creator and line item", () => {
    const columns = createPayoutColumns({
      currency: "EUR",
      selectable: false,
      releaseLock: null,
    });
    const creator = columns.find((column) => column.id === "creator");
    const actions = columns.find((column) => column.id === "actions");
    if (!creator || !("accessorFn" in creator)) throw new Error("no accessor");
    if (typeof actions?.cell !== "function") throw new Error("no actions cell");
    const original = makeSettlementRow({
      creatorName: "Priya Raman",
      brief: "Reel",
    });
    const menu = actions.cell({ row: { original } } as never);

    expect(creator.accessorFn?.(original, 0)).toBe("Priya Raman Reel");
    expect(renderToString(createElement("div", null, menu))).toContain(
      'aria-label="Actions for Priya Raman: Reel, ',
    );
  });
});
