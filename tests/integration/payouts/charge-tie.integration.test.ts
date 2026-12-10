import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { tieToChargeIfItFits } from "@/features/payouts/release-payout";
import { asCents } from "@/lib/money";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCampaign, seedCreator } from "../../helpers/seed";

const CHARGE = "ch_tie";

async function campaignWithPayouts(lines: number) {
  const brand = await seedBrand();
  const creator = await seedCreator();
  const campaign = await seedCampaign(
    brand.brandId,
    Array.from({ length: lines }, () => ({ creatorId: creator.creatorId })),
  );
  const payoutIds: string[] = [];
  for (const lineItemId of campaign.lineItemIds) {
    const payout = await prisma.payout.create({
      data: { campaignId: campaign.campaignId, lineItemId, currency: "EUR" },
    });
    payoutIds.push(payout.id);
  }
  return { campaignId: campaign.campaignId, payoutIds };
}

const releases = fc.array(
  fc.record({
    amount: fc.integer({ min: 1, max: 60_000 }),
    currency: fc.constantFrom("EUR", "EUR", "EUR", "USD"),
  }),
  { minLength: 1, maxLength: 6 },
);

describe("invariant: transfers tied to one charge never add up to more than the charge", () => {
  it("ties a payout to the charge exactly while the campaign's other released transfers in the charge's currency plus it still fit", async () => {
    await fc.assert(
      fc.asyncProperty(
        releases,
        fc.integer({ min: 1, max: 200_000 }),
        async (planned, charge) => {
          const { campaignId, payoutIds } = await campaignWithPayouts(
            planned.length,
          );
          const released = new Map<string, number>();
          let tied = 0;

          for (const [i, { amount, currency }] of planned.entries()) {
            const before = released.get(currency) ?? 0;
            const tie = () =>
              tieToChargeIfItFits({
                payoutId: payoutIds[i],
                campaignId,
                amountCents: asCents(amount),
                currency: "EUR",
                sourceTransactionId: CHARGE,
                sourceAmountCents: asCents(charge),
              });
            const source = currency === "EUR" ? await tie() : null;

            if (currency === "EUR") {
              expect(source).toBe(before + amount <= charge ? CHARGE : null);
            }
            if (source === CHARGE) tied += amount;
            expect(tied).toBeLessThanOrEqual(charge);

            await prisma.payout.update({
              where: { id: payoutIds[i] },
              data: {
                stripeTransferId: `tr_tie_${payoutIds[i]}`,
                stripeTransferAmount: amount,
                stripeTransferCurrency: currency.toLowerCase(),
              },
            });
            if (currency === "EUR") expect(await tie()).toBe(source);
            released.set(currency, before + amount);
          }
        },
      ),
      { numRuns: 40 },
    );
  }, 120_000);
});
