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
