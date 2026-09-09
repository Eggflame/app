import { describe, expect, it } from "vitest";
import type { CampaignStatus } from "@/features/campaigns/status";
import { deriveWaitingOn } from "./waiting-on";

const NOW = new Date("2026-09-09T00:00:00Z");
const PAST = new Date("2026-09-01T00:00:00Z");
const FUTURE = new Date("2026-09-12T00:00:00Z");

describe("deriveWaitingOn", () => {
  it.each<CampaignStatus>(["draft", "completed", "cancelled"])(
    "is null when status is %s",
    (status) => {
      expect(
        deriveWaitingOn({ status, invoice: null, lineItems: [] }),
      ).toBeNull();
    },
  );

  it("waits on review when a deliverable is not approved", () => {
    const result = deriveWaitingOn({
      status: "active",
      invoice: null,
      lineItems: [
        { amount: 1000, deliverable: { status: "pending" }, payout: null },
        { amount: 2000, deliverable: { status: "approved" }, payout: null },
      ],
    });
    expect(result).toEqual({ kind: "review", count: 1 });
  });

  it("waits on release when a payout is eligible", () => {
    const result = deriveWaitingOn(
      {
        status: "active",
        invoice: { stripeInvoiceStatus: "paid", fundsAvailableAt: PAST },
        lineItems: [
          {
            amount: 5000,
            deliverable: { status: "approved" },
            payout: { stripeTransferId: null },
          },
        ],
      },
      NOW,
    );
    expect(result).toEqual({ kind: "release", count: 1 });
  });

  it("waits on invoice when there is no invoice yet", () => {
    const result = deriveWaitingOn({
      status: "active",
      invoice: null,
      lineItems: [
        { amount: 1000, deliverable: { status: "approved" }, payout: null },
      ],
    });
    expect(result).toEqual({ kind: "invoice" });
  });

  it("waits on invoice when the invoice exists but isn't paid", () => {
    const result = deriveWaitingOn({
      status: "active",
      invoice: { stripeInvoiceStatus: "open", fundsAvailableAt: null },
      lineItems: [
        { amount: 1000, deliverable: { status: "approved" }, payout: null },
      ],
    });
    expect(result).toEqual({ kind: "invoice" });
  });

  it("waits on funds when the invoice's funds are not yet available", () => {
    const result = deriveWaitingOn(
      {
        status: "active",
        invoice: { stripeInvoiceStatus: "paid", fundsAvailableAt: FUTURE },
        lineItems: [
          {
            amount: 5000,
            deliverable: { status: "approved" },
            payout: { stripeTransferId: null },
          },
        ],
      },
      NOW,
    );
    expect(result).toEqual({ kind: "funds", availableAt: FUTURE });
  });

  it("does not wait on funds once the funds-available date has passed", () => {
    const result = deriveWaitingOn(
      {
        status: "active",
        invoice: { stripeInvoiceStatus: "paid", fundsAvailableAt: PAST },
        lineItems: [
          {
            amount: 0,
            deliverable: { status: "approved" },
            payout: { stripeTransferId: null },
          },
        ],
      },
      NOW,
    );
    expect(result).toBeNull();
  });

  it("is null once everything is settled", () => {
    const result = deriveWaitingOn(
      {
        status: "active",
        invoice: { stripeInvoiceStatus: "paid", fundsAvailableAt: PAST },
        lineItems: [
          {
            amount: 1000,
            deliverable: { status: "approved" },
            payout: { stripeTransferId: "tr_123" },
          },
        ],
      },
      NOW,
    );
    expect(result).toBeNull();
  });
});
