import { describe, expect, it, vi } from "vitest";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";
import {
  createPayoutTransferIndex,
  DUPLICATE_PAYOUT_TRANSFERS_PIPELINE,
  findDuplicatePayoutTransfers,
} from "./duplicate-payout-transfers";

vi.mock("@/lib/prisma");

describe("createPayoutTransferIndex", () => {
  it("builds a unique index that covers string transfer ids only", async () => {
    resolve(db.$runCommandRaw, { ok: 1 });

    await createPayoutTransferIndex();

    expect(db.$runCommandRaw).toHaveBeenCalledWith({
      createIndexes: "payout",
      indexes: [
        {
          key: { stripeTransferId: 1 },
          name: "payout_stripeTransferId_unique",
          unique: true,
          partialFilterExpression: { stripeTransferId: { $type: "string" } },
        },
      ],
    });
  });
});

describe("DUPLICATE_PAYOUT_TRANSFERS_PIPELINE", () => {
  it("ignores payouts with a null or missing transfer", () => {
    expect(DUPLICATE_PAYOUT_TRANSFERS_PIPELINE[0]).toEqual({
      $match: { stripeTransferId: { $type: "string" } },
    });
  });
});

describe("findDuplicatePayoutTransfers", () => {
  it("lists each shared transfer with its payout ids", async () => {
    vi.mocked(db.payout.aggregateRaw).mockResolvedValue([
      { _id: "tr_1", payoutIds: [{ $oid: "po_1" }, { $oid: "po_2" }] },
    ] as never);

    expect(await findDuplicatePayoutTransfers()).toEqual([
      { stripeTransferId: "tr_1", payoutIds: ["po_1", "po_2"] },
    ]);
  });
});
