import { describe, expect, it } from "vitest";
import { formatDate } from "@/lib/format";
import { makeSettlementRow } from "./fixtures";
import { deliverableStatusPhrase, statusPhrase } from "./row-status";

describe("statusPhrase", () => {
  it("waits on the funds-available date once the invoice is paid", () => {
    const fundsAvailableAt = new Date("2999-01-01T00:00:00.000Z");
    expect(
      statusPhrase(
        makeSettlementRow({
          deliverable: { id: "del_1", status: "approved" },
          invoicePaid: true,
          eligible: false,
          fundsAvailableAt,
        }),
      ),
    ).toEqual({
      label: `Funds available on ${formatDate(fundsAvailableAt)}`,
      tone: "muted",
    });
  });

  it("falls back to awaiting payout once the funds have landed", () => {
    expect(
      statusPhrase(
        makeSettlementRow({
          deliverable: { id: "del_1", status: "approved" },
          invoicePaid: true,
          eligible: false,
          fundsAvailableAt: new Date("2020-01-01T00:00:00.000Z"),
        }),
      ),
    ).toEqual({ label: "Awaiting payout", tone: "muted" });
  });
});

describe("deliverableStatusPhrase", () => {
  it("reads as needing attention while the deliverable is pending", () => {
    expect(
      deliverableStatusPhrase(
        makeSettlementRow({ deliverable: { id: "del_1", status: "pending" } }),
      ),
    ).toEqual({ label: "Awaiting sign-off", tone: "ready" });
  });

  it("ignores payout state once the deliverable is approved", () => {
    expect(
      deliverableStatusPhrase(
        makeSettlementRow({
          deliverable: { id: "del_1", status: "approved" },
          eligible: true,
        }),
      ),
    ).toEqual({ label: "Approved", tone: "muted" });
  });
});
