import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatCurrency } from "@/lib/format";
import { asCents, type Cents, type Major, toCents } from "@/lib/money";
import { buildBalanceRows } from "./balance-segments";

const RUNS = { numRuns: 300 };
const HELD = ["EUR", "USD"];
const UNHELD = ["GBP", "CHF", "SEK", "JPY"];

const cents = fc
  .integer({ min: 0, max: 100_000_000 })
  .map((amount) => asCents(amount));
const stripeBalance = fc.dictionary(fc.constantFrom(...HELD, ...UNHELD), cents);
const readyByCurrency = fc.dictionary(
  fc.constantFrom(...HELD, ...UNHELD),
  cents,
);
const estimate = fc.option(cents, { nil: null });

const input = readyByCurrency.chain((ready) =>
  fc.record({
    availableByCurrency: stripeBalance,
    pendingByCurrency: stripeBalance,
    readyByCurrency: fc.constant(ready),
    estimatedReadyCents: fc.record(
      Object.fromEntries(
        Object.keys(ready)
          .filter((currency) => UNHELD.includes(currency))
          .map((currency) => [currency, estimate]),
      ),
      { requiredKeys: [] },
    ) as fc.Arbitrary<Record<string, Cents | null>>,
  }),
);

type Input = {
  availableByCurrency: Record<string, Cents>;
  pendingByCurrency: Record<string, Cents>;
  readyByCurrency: Record<string, Cents>;
  estimatedReadyCents: Record<string, Cents | null>;
};

function reservedIn(currency: string, given: Input): number {
  const held: number = given.readyByCurrency[currency] ?? 0;
  if (currency !== "EUR") return held;
  return Object.entries(given.readyByCurrency)
    .filter(([code, amount]) => UNHELD.includes(code) && amount > 0)
    .reduce<number>(
      (sum, [code]) => sum + (given.estimatedReadyCents[code] ?? 0),
      held,
    );
}

const segmentCents = (segment: { amount: Major }): number =>
  toCents(segment.amount);

describe("admin home balance rows", () => {
  it("reserve every cent of ready payouts, with unheld currencies folded into EUR at their estimate", () => {
    fc.assert(
      fc.property(input, (given) => {
        const rows = buildBalanceRows(given);

        for (const currency of HELD) {
          const row = rows.find((r) => r.currency === currency);
          const reserved = row
            ? segmentCents(row.ready) + segmentCents(row.short)
            : 0;
          expect(reserved).toBe(reservedIn(currency, given));
        }
      }),
      RUNS,
    );
  });

  it("split each row's available balance into covered ready and free, with the rest short", () => {
    fc.assert(
      fc.property(input, (given) => {
        for (const row of buildBalanceRows(given)) {
          const available = given.availableByCurrency[row.currency] ?? 0;
          const reserved = reservedIn(row.currency, given);
          expect(segmentCents(row.ready) + segmentCents(row.free)).toBe(
            available,
          );
          expect(segmentCents(row.short)).toBe(
            Math.max(reserved - available, 0),
          );
          expect(segmentCents(row.pending)).toBe(
            given.pendingByCurrency[row.currency] ?? 0,
          );
        }
      }),
      RUNS,
    );
  });

  it("show only held currencies, once each, sorted, and name every unheld ready payout in the EUR row", () => {
    fc.assert(
      fc.property(input, (given) => {
        const rows = buildBalanceRows(given);
        const codes = rows.map((row) => row.currency);
        expect(codes.every((code) => HELD.includes(code))).toBe(true);
        expect(codes).toEqual([...new Set(codes)].sort());

        const notes = rows.find((r) => r.currency === "EUR")?.settlingNotes;
        const unheld = Object.entries(given.readyByCurrency).filter(
          ([code, amount]) => UNHELD.includes(code) && amount > 0,
        );
        for (const [code, amount] of unheld) {
          const label = formatCurrency(amount, code);
          const verb =
            given.estimatedReadyCents[code] == null ? "Excludes" : "Includes";
          expect(
            notes?.filter(
              (note) => note.startsWith(verb) && note.includes(label),
            ),
          ).toHaveLength(1);
        }
        if (unheld.length === 0) {
          expect(rows.every((row) => row.settlingNotes.length === 0)).toBe(
            true,
          );
        }
      }),
      RUNS,
    );
  });
});
