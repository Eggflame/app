import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  grossCents,
  NL_VAT_RATE_PERCENT,
  vatCents,
} from "@/features/campaigns/invoice-totals";
import { platformFeeFromPercent } from "@/features/campaigns/platform-fee";
import {
  buildBalanceRows,
  computeCurrencySegments,
} from "@/features/payouts/balance-segments";
import { computeBalanceShortfall } from "@/features/payouts/balance-shortfall";
import {
  netReceivedCents,
  proportionalSplit,
} from "@/features/payouts/settlement-math";
import { distributePlatformFeeAcrossPayouts } from "@/features/payouts/transfer-math";
import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import { estimateInCreatorCurrency } from "@/lib/fx-estimate";
import {
  asCents,
  convertCents,
  MAX_AMOUNT_CENTS,
  parseMajor,
  ratioShareCents,
  roundedShareCents,
  splitCents,
  subtractCents,
  sumCents,
  toCents,
  toMajor,
} from "@/lib/money";
import { major as asMajor, major } from "@/test/helpers";

const RUNS = { numRuns: 200 };

const cents = fc
  .integer({ min: 0, max: 10_000_000_000 })
  .map((n) => asCents(n));
const balance = fc
  .integer({ min: -10_000_000_000, max: 10_000_000_000 })
  .map((n) => asCents(n));
const treatment = fc.constantFrom<VatTreatment>(
  "nl_vat",
  "nl_vat_inclusive",
  "reverse_charge",
  "none",
);

it("toCents and toMajor round-trip every amount up to the amount limit", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: -MAX_AMOUNT_CENTS, max: MAX_AMOUNT_CENTS }),
      (value) => {
        expect(toCents(toMajor(asCents(value)))).toBe(value);
        const typed = Number(
          `${value < 0 ? "-" : ""}${Math.trunc(Math.abs(value) / 100)}.${String(Math.abs(value) % 100).padStart(2, "0")}`,
        );
        expect(toMajor(toCents(major(typed)))).toBe(typed);
      },
    ),
    RUNS,
  );
});

it("the migration changes no runtime value", () => {
  fc.assert(
    fc.property(fc.double(), (value) => {
      expect(Object.is(toCents(major(value)), Math.round(value * 100))).toBe(
        true,
      );
      expect(Object.is(toMajor(asCents(value)), value / 100)).toBe(true);
    }),
    RUNS,
  );
  fc.assert(
    fc.property(
      cents,
      cents,
      cents.filter((n) => n > 0),
      (a, b, whole) => {
        expect(sumCents(a, b)).toBe(a + b);
        expect(subtractCents(a, b)).toBe(a - b);
        expect(splitCents(a, b, whole)).toBe(
          Number((BigInt(a) * BigInt(b)) / BigInt(whole)),
        );
        expect(
          Object.is(
            roundedShareCents(a, b, whole),
            Math.round((a * b) / whole),
          ),
        ).toBe(true);
      },
    ),
    RUNS,
  );
  fc.assert(
    fc.property(
      cents,
      fc.double({ min: 0, max: 100, noNaN: true }),
      (net, percent) => {
        expect(
          Object.is(
            vatCents(net, "nl_vat"),
            Math.round((net * NL_VAT_RATE_PERCENT) / 100),
          ),
        ).toBe(true);
        expect(
          Object.is(
            platformFeeFromPercent(net, percent),
            Math.round((net * Math.round(percent * 100)) / 10_000),
          ),
        ).toBe(true);
      },
    ),
    RUNS,
  );
  fc.assert(
    fc.property(
      cents,
      cents,
      cents.filter((n) => n > 0),
      fc.double({ min: 0, max: 1_000, noNaN: true }),
      (amount, part, whole, rate) => {
        expect(
          Object.is(
            ratioShareCents(amount, part, whole),
            Math.round((part / whole) * amount),
          ),
        ).toBe(true);
        expect(
          Object.is(convertCents(amount, rate), Math.round(amount * rate)),
        ).toBe(true);
        expect(
          Object.is(
            estimateInCreatorCurrency(amount, "EUR", "USD", rate),
            Math.round(amount * rate),
          ),
        ).toBe(true);
      },
    ),
    RUNS,
  );
  fc.assert(
    fc.property(fc.array(cents, { maxLength: 8 }), cents, (amounts, fee) => {
      const total = amounts.reduce((s, n) => s + n, 0);
      const before =
        fee <= 0 || amounts.length === 0 || total <= 0
          ? amounts.map(() => 0)
          : amounts.map((amount) => Math.round((amount / total) * fee));
      const drift = fee - before.reduce((s, n) => s + n, 0);
      if (before.length > 0 && fee > 0 && total > 0 && drift !== 0) {
        before[before.length - 1] += drift;
      }
      const after = distributePlatformFeeAcrossPayouts({
        payoutLineItemAmounts: amounts,
        campaignPlatformFeeAmount: fee,
      });
      expect(after.length).toBe(before.length);
      after.forEach((share, i) => {
        expect(Object.is(share, before[i])).toBe(true);
      });
    }),
    RUNS,
  );
  fc.assert(
    fc.property(cents, cents, cents, (available, pending, ready) => {
      const segments = computeCurrencySegments({
        currency: "EUR",
        availableCents: available,
        pendingCents: pending,
        readyCents: ready,
      });
      expect(
        Object.is(segments.freeCents, Math.max(available - ready, 0)),
      ).toBe(true);
      expect(
        Object.is(segments.shortfallCents, Math.max(ready - available, 0)),
      ).toBe(true);
      expect(segments.totalCents).toBe(available + pending);
    }),
    RUNS,
  );
  fc.assert(
    fc.property(balance, balance, (available, needed) => {
      const shortfall = computeBalanceShortfall({
        availableCents: available,
        neededCents: needed,
        currency: "EUR",
      });
      if (needed <= 0 || available >= needed) {
        expect(shortfall).toBeNull();
      } else {
        expect(Object.is(shortfall?.shortfallCents, needed - available)).toBe(
          true,
        );
      }
    }),
    RUNS,
  );
  const held = fc.dictionary(fc.constantFrom("EUR", "USD"), balance);
  fc.assert(
    fc.property(held, held, held, (available, pending, ready) => {
      const rows = buildBalanceRows({
        availableByCurrency: available,
        pendingByCurrency: pending,
        readyByCurrency: ready,
      });
      const expected = ["EUR", "USD"]
        .filter((c) => c in available || c in pending || c in ready)
        .map((currency) => {
          const a = available[currency] ?? 0;
          const p = pending[currency] ?? 0;
          const r = ready[currency] ?? 0;
          const short = Math.max(r - a, 0);
          return {
            currency,
            ready: (r - short) / 100,
            short: short / 100,
            free: Math.max(a - r, 0) / 100,
            pending: p / 100,
            total: a + p,
          };
        })
        .filter((row) => row.total > 0 || row.short > 0);
      expect(
        rows.map((row) => ({
          currency: row.currency,
          ready: row.ready.amount,
          short: row.short.amount,
          free: row.free.amount,
          pending: row.pending.amount,
        })),
      ).toEqual(expected.map(({ total: _total, ...row }) => row));
    }),
    RUNS,
  );
  fc.assert(
    fc.property(
      fc.option(fc.integer(), { nil: undefined }),
      fc.option(fc.integer(), { nil: null }),
      (missing, empty) => {
        expect(asCents(missing)).toBe(missing);
        expect(asCents(empty)).toBe(empty);
        expect(Object.is(asCents(missing) ?? sumCents(), missing ?? 0)).toBe(
          true,
        );
        expect(asCents(empty) ?? asCents(missing) ?? null).toBe(
          empty ?? missing ?? null,
        );
      },
    ),
    RUNS,
  );
  fc.assert(
    fc.property(fc.stringMatching(/^\d*\.?\d{0,2}$/), (text) => {
      expect(
        Object.is(
          parseMajor(text),
          text === "" || text === "." ? 0 : Number(text),
        ),
      ).toBe(true);
    }),
    RUNS,
  );
});

describe("toCents and toMajor", () => {
  it("always return an integer for a finite amount", () => {
    fc.assert(
      fc.property(fc.double({ min: -1e9, max: 1e9, noNaN: true }), (major) => {
        expect(Number.isInteger(toCents(asMajor(major)))).toBe(true);
      }),
      RUNS,
    );
  });
});

describe("brand VAT", () => {
  it("is never negative, never above the rate plus half a cent, and zero unless nl_vat", () => {
    fc.assert(
      fc.property(cents, treatment, (net, vatTreatment) => {
        const vat = vatCents(net, vatTreatment);
        expect(Number.isInteger(vat)).toBe(true);
        expect(vat).toBeGreaterThanOrEqual(0);
        if (vatTreatment !== "nl_vat") {
          expect(vat).toBe(0);
        } else {
          expect(
            Math.abs(vat - (net * NL_VAT_RATE_PERCENT) / 100),
          ).toBeLessThanOrEqual(0.5);
        }
      }),
      RUNS,
    );
  });

  it("makes gross the net plus VAT and never below the net", () => {
    fc.assert(
      fc.property(cents, treatment, (net, vatTreatment) => {
        expect(grossCents(net, vatTreatment)).toBe(
          net + vatCents(net, vatTreatment),
        );
        expect(grossCents(net, vatTreatment)).toBeGreaterThanOrEqual(net);
      }),
      RUNS,
    );
  });

  it("grows with the net amount", () => {
    fc.assert(
      fc.property(cents, cents, treatment, (a, b, vatTreatment) => {
        const [low, high] = a <= b ? [a, b] : [b, a];
        expect(grossCents(low, vatTreatment)).toBeLessThanOrEqual(
          grossCents(high, vatTreatment),
        );
      }),
      RUNS,
    );
  });
});

describe("FX estimate", () => {
  it("is null for the same currency in any case and for a missing rate", () => {
    fc.assert(
      fc.property(
        cents,
        fc.constantFrom("EUR", "GBP", "USD", "eur", "Gbp"),
        fc.double({ min: 0.01, max: 100, noNaN: true }),
        (amount, currency, rate) => {
          expect(
            estimateInCreatorCurrency(
              amount,
              currency,
              currency.toUpperCase(),
              rate,
            ),
          ).toBeNull();
          expect(
            estimateInCreatorCurrency(amount, currency, "JPY", null),
          ).toBeNull();
        },
      ),
      RUNS,
    );
  });

  it("returns a non-negative integer that stays within half a cent of the exact conversion", () => {
    fc.assert(
      fc.property(
        cents,
        fc.double({ min: 0.01, max: 100, noNaN: true }),
        (amount, rate) => {
          const estimate = estimateInCreatorCurrency(
            amount,
            "EUR",
            "USD",
            rate,
          );
          expect(estimate).not.toBeNull();
          expect(Number.isInteger(estimate)).toBe(true);
          expect(estimate).toBeGreaterThanOrEqual(0);
          expect(Math.abs((estimate ?? 0) - amount * rate)).toBeLessThanOrEqual(
            0.5,
          );
        },
      ),
      RUNS,
    );
  });
});

describe("settlement split", () => {
  const lines = fc.array(fc.integer({ min: 1, max: 5_000_000 }), {
    minLength: 1,
    maxLength: 12,
  });

  const settlement = fc
    .record({
      lines,
      fee: fc.integer({ min: 0, max: 2_000_000 }),
      treatment,
      rate: fc.double({
        min: 0.2,
        max: 5,
        noNaN: true,
        noDefaultInfinity: true,
      }),
    })
    .map(({ lines: lineAmounts, fee, treatment: vatTreatment, rate }) => {
      const net = lineAmounts.reduce((sum, n) => sum + n, 0) + fee;
      const gross = grossCents(asCents(net), vatTreatment);
      const received = Math.round(gross * rate);
      return { lineAmounts, net, gross, received };
    });

  it("never pays more than was received and never pays a negative share", () => {
    fc.assert(
      fc.property(settlement, ({ lineAmounts, net, gross, received }) => {
        const netReceived = netReceivedCents({
          receivedCents: asCents(received),
          invoiceTotalCents: gross,
          invoiceTotalExcludingTaxCents: asCents(net),
        });
        const shares = lineAmounts.map((line) =>
          proportionalSplit({
            receivedCents: netReceived,
            brandInvoiceTotalCents: asCents(net),
            lineItemBrandAmountCents: asCents(line),
          }),
        );

        expect(netReceived).toBeGreaterThanOrEqual(0);
        expect(netReceived).toBeLessThanOrEqual(received);
        for (const share of shares) {
          expect(share).toBeGreaterThanOrEqual(0);
          expect(share).toBeLessThanOrEqual(netReceived);
        }
        expect(shares.reduce((sum, n) => sum + n, 0)).toBeLessThanOrEqual(
          netReceived,
        );
      }),
      RUNS,
    );
  });

  it("leaves less than one cent per line item on the platform", () => {
    fc.assert(
      fc.property(settlement, ({ lineAmounts, net, received }) => {
        const shares = lineAmounts.map((line) =>
          proportionalSplit({
            receivedCents: asCents(received),
            brandInvoiceTotalCents: asCents(net),
            lineItemBrandAmountCents: asCents(line),
          }),
        );
        const leftover =
          (received * lineAmounts.reduce((sum, n) => sum + n, 0)) / net -
          shares.reduce((sum, n) => sum + n, 0);

        expect(leftover).toBeGreaterThanOrEqual(-1e-6);
        expect(leftover).toBeLessThan(lineAmounts.length);
      }),
      RUNS,
    );
  });

  it("pays a bigger line at least as much as a smaller one", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000_000 }),
        fc.integer({ min: 1, max: 5_000_000 }),
        fc.integer({ min: 0, max: 5_000_000 }),
        fc.integer({ min: 0, max: 5_000_000 }),
        (received, total, a, b) => {
          const small = Math.min(a, b, total);
          const big = Math.min(Math.max(a, b), total);
          const split = (line: number) =>
            proportionalSplit({
              receivedCents: asCents(received),
              brandInvoiceTotalCents: asCents(total),
              lineItemBrandAmountCents: asCents(line),
            });
          expect(split(small)).toBeLessThanOrEqual(split(big));
        },
      ),
      RUNS,
    );
  });
});

describe("toMajor replaces a hand-written cents / 100", () => {
  const anyCents = fc.integer({
    min: -Number(MAX_AMOUNT_CENTS),
    max: Number(MAX_AMOUNT_CENTS),
  });

  it("returns the same number as cents / 100", () => {
    fc.assert(
      fc.property(anyCents, (value) => {
        expect(Object.is(toMajor(asCents(value)), value / 100)).toBe(true);
      }),
      RUNS,
    );
  });

  it("formats the line item amount cell the same way", () => {
    const cell = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
    fc.assert(
      fc.property(anyCents, (value) => {
        expect(toMajor(asCents(value)).toLocaleString("en-US", cell)).toBe(
          (value / 100).toLocaleString("en-US", cell),
        );
        expect(toMajor(asCents(value)).toLocaleString("nl-NL", cell)).toBe(
          (value / 100).toLocaleString("nl-NL", cell),
        );
      }),
      RUNS,
    );
  });
});
