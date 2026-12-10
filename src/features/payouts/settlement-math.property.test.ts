import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import { netReceivedCents, proportionalSplit } from "./settlement-math";

const lineAmounts = fc.array(fc.integer({ min: 1, max: 5_000_000 }), {
  minLength: 1,
  maxLength: 12,
});
const feeCents = fc.integer({ min: 0, max: 2_000_000 });
const taxPercent = fc.integer({ min: 0, max: 25 });
const conversionRate = fc.double({
  min: 0.2,
  max: 5,
  noNaN: true,
  noDefaultInfinity: true,
});

describe("converted-currency settlement split", () => {
  it("never pays creators more than the net received amount", () => {
    fc.assert(
      fc.property(
        lineAmounts,
        feeCents,
        taxPercent,
        conversionRate,
        (lines, fee, percent, rate) => {
          const net = lines.reduce((sum, n) => sum + n, 0) + fee;
          const tax = Math.floor((net * percent) / 100);
          const gross = net + tax;
          const received = Math.round(gross * rate);
          const netReceived = netReceivedCents({
            receivedCents: asCents(received),
            invoiceTotalCents: asCents(gross),
            invoiceTotalExcludingTaxCents: asCents(net),
          });
          const shares = lines.map((line) =>
            proportionalSplit({
              receivedCents: netReceived,
              brandInvoiceTotalCents: asCents(net),
              lineItemBrandAmountCents: asCents(line),
            }),
          );
          const total = shares.reduce((sum, n) => sum + n, 0);

          expect(netReceived).toBeLessThanOrEqual(received);
          expect(total).toBeLessThanOrEqual(netReceived);
          expect(total).toBeLessThanOrEqual(
            Math.floor((received * net) / gross),
          );
        },
      ),
    );
  });
});

describe("unmatched-currency split", () => {
  it("gives each line its exact share of the received amount rounded down, so the parts never add up to more", () => {
    fc.assert(
      fc.property(
        lineAmounts,
        feeCents,
        fc.integer({ min: 0, max: 1_000_000_000 }),
        (lines, fee, received) => {
          const total = lines.reduce((sum, n) => sum + n, 0) + fee;
          const parts = lines.map((line) =>
            proportionalSplit({
              receivedCents: asCents(received),
              brandInvoiceTotalCents: asCents(total),
              lineItemBrandAmountCents: asCents(line),
            }),
          );

          parts.forEach((part, i) => {
            const exact = BigInt(received) * BigInt(lines[i]);
            expect(BigInt(part) * BigInt(total)).toBeLessThanOrEqual(exact);
            expect(BigInt(part + 1) * BigInt(total)).toBeGreaterThan(exact);
          });
          expect(parts.reduce((sum, n) => sum + n, 0)).toBeLessThanOrEqual(
            received,
          );
        },
      ),
      { numRuns: 300 },
    );
  });
});
