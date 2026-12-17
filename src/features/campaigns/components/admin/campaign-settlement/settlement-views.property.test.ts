import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isCampaignLocked } from "@/features/campaigns/lock";
import type { CampaignStatus } from "@/features/campaigns/status";
import {
  deriveWaitingOn,
  type WaitingOn,
} from "@/features/campaigns/waiting-on";
import { asCents } from "@/lib/money";
import { buildSettlementRow } from "./build-settlement-row";
import { deriveDeliverableNextAction } from "./derive-deliverable-next-action";
import { deriveNextAction, type NextAction } from "./derive-next-action";
import { isRowPayoutReleased, statusPhrase } from "./row-status";
import type { InvoiceSummary, SettlementRow } from "./types";

type InvoiceStatus = "draft" | "open" | "paid" | "void" | "uncollectible";

const adjustment = fc.oneof(
  { weight: 4, arbitrary: fc.constant(null) },
  { weight: 1, arbitrary: fc.constant(0) },
  { weight: 1, arbitrary: fc.integer({ min: 1, max: 1_000_000 }) },
);

const line = fc
  .record({
    amount: fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 1_000_000 })),
    payoutMode: fc.constantFrom("auto", "manual"),
    deliverable: fc.oneof(
      { weight: 4, arbitrary: fc.constant("approved" as const) },
      { weight: 1, arbitrary: fc.constant("pending" as const) },
      { weight: 1, arbitrary: fc.constant(null) },
    ),
    hasPayout: fc.boolean(),
    transferred: fc.boolean(),
    reversed: fc.constantFrom("none", "partly", "fully"),
    selfBilling: fc.constantFrom("pending", "issued", "failed"),
  })
  .map((facts) => {
    const transferred =
      facts.hasPayout &&
      facts.transferred &&
      facts.deliverable === "approved" &&
      facts.amount > 0;
    return {
      ...facts,
      transferred,
      selfBilling: transferred ? facts.selfBilling : "pending",
    };
  });

const campaign = fc
  .record({
    status: fc.constantFrom<CampaignStatus>(
      "draft",
      "active",
      "completed",
      "cancelled",
    ),
    archived: fc.boolean(),
    invoice: fc.option(
      fc.record({
        status: fc.oneof(
          { weight: 4, arbitrary: fc.constant<InvoiceStatus>("paid") },
          { weight: 2, arbitrary: fc.constant<InvoiceStatus>("open") },
          {
            weight: 1,
            arbitrary: fc.constantFrom<InvoiceStatus>(
              "draft",
              "void",
              "uncollectible",
            ),
          },
        ),
        amountRefunded: adjustment,
        amountCredited: adjustment,
        fundsAvailableAt: fc.option(fc.constant(new Date("2026-06-01")), {
          nil: null,
        }),
      }),
      { nil: null, freq: 6 },
    ),
    lines: fc.array(line, { maxLength: 3 }),
  })
  .map((facts) => ({
    ...facts,
    archived: facts.status === "draft" ? false : facts.archived,
  }));

type Campaign = typeof campaign extends fc.Arbitrary<infer T> ? T : never;
type Line = Campaign["lines"][number];

function payoutOf(facts: Line, index: number) {
  if (!facts.hasPayout) return null;
  const transferAmount = facts.transferred ? asCents(facts.amount) : null;
  return {
    id: `po_${index}`,
    stripeTransferId: facts.transferred ? `tr_${index}` : null,
    transferAmount,
    transferAmountReversed:
      transferAmount === null || facts.reversed === "none"
        ? null
        : asCents(
            facts.reversed === "fully" ? transferAmount : transferAmount - 1,
          ),
    transferCurrency: facts.transferred ? "eur" : null,
    selfBilling: facts.selfBilling,
    selfBilledUrl: null,
    selfBilledNumber: null,
  };
}

function rowsOf(chosen: Campaign): SettlementRow[] {
  return chosen.lines.map((facts, index) =>
    buildSettlementRow({
      lineItemId: `li_${index}`,
      brief: "Brief",
      amountCents: asCents(facts.amount),
      vatTreatment: "none",
      campaignCurrency: "eur",
      creatorOrganizationId: `org_${index}`,
      creatorName: `Creator ${index}`,
      creatorCurrency: "eur",
      fxRate: null,
      payoutMode: facts.payoutMode,
      deliverable: facts.deliverable
        ? { id: `dl_${index}`, status: facts.deliverable }
        : null,
      trackedLink: null,
      payout: payoutOf(facts, index),
      invoiceStatus: chosen.invoice?.status ?? null,
      invoiceFundsAvailableAt: chosen.invoice?.fundsAvailableAt ?? null,
      invoiceAmountRefunded: asCents(chosen.invoice?.amountRefunded ?? null),
      invoiceAmountCredited: asCents(chosen.invoice?.amountCredited ?? null),
      campaignCancelled: chosen.status === "cancelled",
    }),
  );
}

function invoiceSummary(chosen: Campaign): InvoiceSummary | null {
  if (!chosen.invoice) return null;
  return {
    id: "in_1",
    stripeInvoiceStatus: chosen.invoice.status,
    stripeInvoicePaidAt: null,
    stripeInvoiceDueDate: null,
    stripeInvoiceAmountDue: null,
    stripeInvoiceTax: null,
    stripeDashboardUrl: "https://dashboard.stripe.com/test/invoices/in_1",
    currency: "eur",
    createdAt: new Date("2026-05-01"),
    fundsAvailableAt: chosen.invoice.fundsAvailableAt,
    amountRefunded: asCents(chosen.invoice.amountRefunded),
    amountCredited: asCents(chosen.invoice.amountCredited),
  };
}

const lockedOf = (chosen: Campaign) =>
  isCampaignLocked({
    status: chosen.status,
    archivedAt: chosen.archived ? new Date("2026-06-01") : null,
  });

function page(chosen: Campaign): NextAction {
  return deriveNextAction({
    campaignStatus: chosen.status,
    locked: lockedOf(chosen),
    invoice: invoiceSummary(chosen),
    rows: rowsOf(chosen),
  });
}

function list(chosen: Campaign): WaitingOn {
  return deriveWaitingOn({
    status: chosen.status,
    archived: chosen.archived,
    invoice: chosen.invoice
      ? {
          stripeInvoiceStatus: chosen.invoice.status,
          fundsAvailableAt: chosen.invoice.fundsAvailableAt,
          amountRefunded: asCents(chosen.invoice.amountRefunded),
          amountCredited: asCents(chosen.invoice.amountCredited),
        }
      : null,
    lineItems: chosen.lines.map((facts, index) => {
      const payout = payoutOf(facts, index);
      return {
        amount: asCents(facts.amount),
        deliverable: facts.deliverable ? { status: facts.deliverable } : null,
        payout: payout
          ? {
              stripeTransferId: payout.stripeTransferId,
              stripeTransferAmount: payout.transferAmount,
              transferAmountReversed: payout.transferAmountReversed,
              selfBillingStatus: payout.selfBilling,
            }
          : null,
      };
    }),
  });
}

function listStepFor(next: NextAction, archived: boolean): WaitingOn {
  if (archived && next.kind === "invoice-unresolvable") return null;
  switch (next.kind) {
    case "invoice-missing":
    case "invoice-draft":
    case "invoice-unresolvable":
      return { kind: "fix-invoice" };
    case "approve-deliverables":
      return { kind: "review", count: next.deliverableIds.length };
    case "self-billed-failed":
      return { kind: "fix-self-billing" };
    case "release-payouts":
      return { kind: "release", count: next.payoutIds.length };
    case "waiting-on-payment":
      return { kind: "invoice" };
    case "payouts-blocked":
      return { kind: "blocked", count: next.payouts.length };
    default:
      return null;
  }
}

const blockedRow = (row: SettlementRow) =>
  row.payout != null &&
  !row.payout.transferId &&
  row.deliverable?.status === "approved" &&
  row.amountCents > 0 &&
  row.invoicePaid &&
  row.invoiceAdjusted &&
  !row.campaignCancelled;

const reversedRow = (row: SettlementRow) =>
  row.payout?.transferId != null &&
  !isRowPayoutReleased(row) &&
  !row.campaignCancelled;

describe("invariant: Next up in the campaign list always matches the campaign page", () => {
  it("shows the list step of the page's Next up for every campaign", () => {
    fc.assert(
      fc.property(campaign, (chosen) => {
        expect(list(chosen)).toEqual(
          listStepFor(page(chosen), chosen.archived),
        );
      }),
      { numRuns: 300 },
    );
  });

  it("shows the blocked step on an archived campaign whose page shows payouts blocked: active, archived, paid invoice with a 1 cent credit note, one approved unreleased payout", () => {
    fc.assert(
      fc.property(
        campaign.filter((chosen) => chosen.archived),
        (chosen) => {
          expect(list(chosen)).toEqual(
            listStepFor(page(chosen), chosen.archived),
          );
        },
      ),
      {
        numRuns: 300,
        examples: [
          [
            {
              status: "active",
              archived: true,
              invoice: {
                status: "paid",
                amountRefunded: null,
                amountCredited: 1,
                fundsAvailableAt: null,
              },
              lines: [
                {
                  amount: 1,
                  payoutMode: "manual",
                  deliverable: "approved",
                  hasPayout: true,
                  transferred: false,
                  reversed: "none",
                  selfBilling: "pending",
                },
              ],
            },
          ],
        ],
      },
    );
  });
});

describe("invariant: a row never shows settled while its payout is blocked or reversed", () => {
  it("shows a blocked or reversed row as a failure on the payouts table, the deliverable rail and the campaign card", () => {
    fc.assert(
      fc.property(campaign, (chosen) => {
        const rows = rowsOf(chosen);
        const locked = lockedOf(chosen);
        for (const row of rows) {
          const phrase = statusPhrase(row);
          const rail = deriveDeliverableNextAction(row, {
            campaignStatus: chosen.status,
            locked,
            brandName: "Brand",
            amountLabel: "€1",
          });
          if (phrase.label.startsWith("Released")) {
            expect(isRowPayoutReleased(row)).toBe(true);
          }
          if (rail.eyebrow === "Settled") {
            expect(isRowPayoutReleased(row)).toBe(true);
          }
          if (blockedRow(row) || reversedRow(row)) {
            expect(phrase.tone).toBe("failure");
            expect(rail.cta).not.toBe("release");
          }
          if (reversedRow(row)) expect(rail.tone).toBe("error");
        }
        if (page(chosen).kind === "settled") {
          expect(rows.some(blockedRow)).toBe(false);
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe("invariant: a locked campaign offers no approval, release, or invoice retry", () => {
  it("offers none on the campaign card, the deliverable rail or the campaign list", () => {
    fc.assert(
      fc.property(
        campaign.filter((chosen) => lockedOf(chosen)),
        (chosen) => {
          expect([
            "approve-deliverables",
            "release-payouts",
            "invoice-missing",
            "invoice-draft",
          ]).not.toContain(page(chosen).kind);
          expect(["review", "release"]).not.toContain(list(chosen)?.kind);
          for (const row of rowsOf(chosen)) {
            const rail = deriveDeliverableNextAction(row, {
              campaignStatus: chosen.status,
              locked: true,
              brandName: "Brand",
              amountLabel: "€1",
            });
            expect(["approve", "release"]).not.toContain(rail.cta);
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});
