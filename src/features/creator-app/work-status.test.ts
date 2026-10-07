import { describe, expect, it } from "vitest";
import {
  deriveVisibleWork,
  deriveWorkStatus,
  type WorkStatusFacts,
} from "@/features/creator-app/work-status";

const createdAt = new Date("2026-08-01T00:00:00Z");
const transferredAt = new Date("2026-08-14T10:00:00Z");

function unreleasedPayout(): WorkStatusFacts["payouts"][number] {
  return {
    stripeTransferId: null,
    stripeTransferCreatedAt: null,
    createdAt,
    selfBilledInvoice: null,
  };
}

function item(overrides: Partial<WorkStatusFacts> = {}): WorkStatusFacts {
  return {
    campaign: { status: "active" },
    deliverable: { status: "pending" },
    payouts: [unreleasedPayout()],
    ...overrides,
  };
}

describe("deriveWorkStatus", () => {
  it("is pending while the deliverable is not approved", () => {
    expect(deriveWorkStatus(item())).toEqual({ kind: "pending" });
  });

  it("is pending when the line item has no deliverable", () => {
    expect(deriveWorkStatus(item({ deliverable: null }))).toEqual({
      kind: "pending",
    });
  });

  it("is processing when approved and the brand invoice is unpaid", () => {
    expect(
      deriveWorkStatus(item({ deliverable: { status: "approved" } })),
    ).toEqual({ kind: "processing" });
  });

  it("is processing when approved and the invoice is paid but no transfer exists", () => {
    expect(
      deriveWorkStatus(
        item({
          campaign: { status: "completed" },
          deliverable: { status: "approved" },
        }),
      ),
    ).toEqual({ kind: "processing" });
  });

  it("is paid with the transfer date once a transfer exists", () => {
    expect(
      deriveWorkStatus(
        item({
          deliverable: { status: "approved" },
          payouts: [
            {
              stripeTransferId: "tr_1",
              stripeTransferCreatedAt: transferredAt,
              createdAt,
              selfBilledInvoice: { stripeInvoicePdf: "https://pdf.test/1" },
            },
          ],
        }),
      ),
    ).toEqual({
      kind: "paid",
      paidAt: transferredAt,
      invoicePdf: "https://pdf.test/1",
    });
  });

  it("falls back to the payout creation date when the transfer date is missing", () => {
    expect(
      deriveWorkStatus(
        item({
          deliverable: { status: "approved" },
          payouts: [
            {
              stripeTransferId: "tr_1",
              stripeTransferCreatedAt: null,
              createdAt,
              selfBilledInvoice: null,
            },
          ],
        }),
      ),
    ).toEqual({ kind: "paid", paidAt: createdAt, invoicePdf: null });
  });
});

describe("deriveVisibleWork", () => {
  it("excludes line items on draft and cancelled campaigns", () => {
    const visible = deriveVisibleWork([
      item({ campaign: { status: "draft" } }),
      item({ campaign: { status: "cancelled" } }),
      item({ campaign: { status: "active" } }),
      item({ campaign: { status: "completed" } }),
    ]);

    expect(visible.map(({ item }) => item.campaign.status)).toEqual([
      "active",
      "completed",
    ]);
  });
});
