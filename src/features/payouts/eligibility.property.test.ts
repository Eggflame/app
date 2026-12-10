import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  isCampaignLocked,
  lockedReleaseMessage,
} from "@/features/campaigns/lock";
import { asCents } from "@/lib/money";
import { computeBalanceShortfall } from "./balance-shortfall";
import {
  canReleaseBeforeInvoicePaid,
  INVOICE_ADJUSTED_REASON,
  type ReleasablePayoutGateInput,
  releasablePayoutGate,
  releaseBlockers,
} from "./eligibility";

const maybeCents = fc.option(
  fc
    .oneof(fc.constantFrom(0, 1), fc.integer({ min: -1_000, max: 1_000_000 }))
    .map((value) => asCents(value)),
  { nil: null },
);
const date = fc.option(
  fc.date({
    min: new Date("2000-01-01T00:00:00Z"),
    max: new Date("2100-01-01T00:00:00Z"),
    noInvalidDate: true,
  }),
  { nil: null },
);
const invoiceStatus = fc.option(
  fc.oneof(
    fc.constantFrom("draft", "open", "paid", "void", "uncollectible"),
    fc.string(),
  ),
  { nil: null },
);

const gateInput: fc.Arbitrary<ReleasablePayoutGateInput> = fc.record({
  payout: fc.record({
    stripeTransferId: fc.option(fc.constant("tr_1"), { nil: null }),
  }),
  invoice: fc.option(
    fc.record({
      stripeInvoiceStatus: invoiceStatus,
      fundsAvailableAt: date,
      amountRefunded: maybeCents,
      amountCredited: maybeCents,
    }),
    { nil: null },
  ),
  deliverable: fc.option(
    fc.record({
      status: fc.oneof(fc.constantFrom("approved", "pending"), fc.string()),
    }),
    { nil: null },
  ),
  lineItem: fc.option(
    fc.record({
      amount: fc
        .oneof(fc.constantFrom(-1, 0, 1), fc.integer({ min: -1_000, max: 1e9 }))
        .map((value) => asCents(value)),
    }),
    { nil: null },
  ),
});

const adjusted = (input: ReleasablePayoutGateInput) =>
  (input.invoice?.amountRefunded ?? 0) > 0 ||
  (input.invoice?.amountCredited ?? 0) > 0;

const releasable = (input: ReleasablePayoutGateInput) =>
  !input.payout.stripeTransferId &&
  input.deliverable?.status === "approved" &&
  input.invoice?.stripeInvoiceStatus === "paid" &&
  !adjusted(input) &&
  (input.lineItem?.amount ?? 0) > 0;

describe("invariant: the release gate blocks every unpaid, credited, unapproved or empty payout and never throws", () => {
  it("is eligible exactly when the payout is unreleased, approved, paid, unadjusted and above 0", () => {
    fc.assert(
      fc.property(gateInput, (input) => {
        const blockers = releaseBlockers(input);
        const gate = releasablePayoutGate(input);
        expect(blockers.length === 0).toBe(releasable(input));
        expect(gate.eligible).toBe(blockers.length === 0);
        if (!gate.eligible) expect(gate.reason).toBe(blockers[0]);
      }),
      { numRuns: 300 },
    );
  });

  it("names the refund or credit note as a blocker whatever else blocks the payout", () => {
    fc.assert(
      fc.property(
        gateInput.filter(
          (input) => adjusted(input) && !input.payout.stripeTransferId,
        ),
        (input) => {
          expect(releaseBlockers(input)).toContain(INVOICE_ADJUSTED_REASON);
          expect(
            canReleaseBeforeInvoicePaid({ ...input, currency: "EUR" }),
          ).toBe(false);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("does not read the clock: the funds date never changes the verdict", () => {
    fc.assert(
      fc.property(gateInput, date, (input, fundsAvailableAt) => {
        const moved = input.invoice
          ? { ...input, invoice: { ...input.invoice, fundsAvailableAt } }
          : input;
        expect(releaseBlockers(moved)).toEqual(releaseBlockers(input));
      }),
      { numRuns: 200 },
    );
  });

  it("allows an early release only on an open, unadjusted invoice for an approved, unreleased payout above 0", () => {
    fc.assert(
      fc.property(
        gateInput,
        fc.constantFrom("EUR", "USD", "GBP", "eur", "usd", "JPY", "CHF"),
        (input, currency) => {
          if (!canReleaseBeforeInvoicePaid({ ...input, currency })) return;
          expect(input.invoice?.stripeInvoiceStatus).toBe("open");
          expect(input.payout.stripeTransferId).toBeNull();
          expect(input.deliverable?.status).toBe("approved");
          expect(adjusted(input)).toBe(false);
          expect(input.lineItem?.amount ?? 0).toBeGreaterThan(0);
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe("invariant: a cancelled or archived campaign is locked", () => {
  it("locks exactly the cancelled or archived campaigns and says which one it is", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("draft", "active", "completed", "cancelled"),
        date,
        (status, archivedAt) => {
          const locked = isCampaignLocked({ status, archivedAt });
          expect(locked).toBe(status === "cancelled" || archivedAt !== null);
          if (!locked) return;
          expect(lockedReleaseMessage({ status })).toMatch(
            status === "cancelled" ? /cancelled/ : /archived/,
          );
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe("invariant: a short balance is reported as the exact gap", () => {
  it("reports a shortfall only when the balance cannot cover the payout, and the gap closes it", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1_000_000, max: 1e9 }),
        fc.integer({ min: -1_000, max: 1e9 }),
        (available, needed) => {
          const shortfall = computeBalanceShortfall({
            availableCents: asCents(available),
            neededCents: asCents(needed),
            currency: "EUR",
          });
          if (needed <= 0 || available >= needed) {
            expect(shortfall).toBeNull();
            return;
          }
          expect(shortfall?.shortfallCents).toBeGreaterThan(0);
          expect(available + (shortfall?.shortfallCents ?? 0)).toBe(needed);
        },
      ),
      { numRuns: 200 },
    );
  });
});
