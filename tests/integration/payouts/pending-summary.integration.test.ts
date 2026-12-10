import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { getPendingPayoutsSummary } from "@/features/payouts/db";
import type { CampaignStatus } from "../../../generated/prisma/enums";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCampaign, seedCreator } from "../../helpers/seed";
import { wipeDatabase } from "../env";

const RUNS = Number(process.env.MODEL_RUNS) || 30;

const CREATORS = {
  none: { taxCountry: "DE", taxIdTypes: [] },
  nl_vat: { taxCountry: "NL", taxIdTypes: ["eu_vat"] },
  reverse_charge: { taxCountry: "DE", taxIdTypes: ["eu_vat"] },
} as const;
type CreatorKind = keyof typeof CREATORS;

const adjustment = fc.oneof(
  { arbitrary: fc.constantFrom(undefined, null, 0), weight: 4 },
  { arbitrary: fc.constantFrom(1, 2_500), weight: 1 },
);

const invoice = (status: fc.Arbitrary<string>) =>
  fc.record({
    status,
    amountRefunded: adjustment,
    amountCredited: adjustment,
  });

const sentInvoiceStatus = fc.oneof(
  { arbitrary: fc.constant("paid"), weight: 3 },
  {
    arbitrary: fc.constantFrom("draft", "open", "void", "uncollectible"),
    weight: 2,
  },
);

const line = fc.record({
  amount: fc.integer({ min: 0, max: 2_000_000 }),
  approved: fc.oneof(
    { arbitrary: fc.constant(true), weight: 3 },
    { arbitrary: fc.constant(false), weight: 1 },
  ),
  creator: fc.constantFrom<CreatorKind>("none", "nl_vat", "reverse_charge"),
  transfer: fc.constantFrom("absent", "null", "set"),
});

const campaignStatus = fc.oneof(
  { arbitrary: fc.constant<CampaignStatus>("active"), weight: 3 },
  {
    arbitrary: fc.constantFrom<CampaignStatus>(
      "completed",
      "cancelled",
      "draft",
    ),
    weight: 3,
  },
);

const campaign = campaignStatus.chain((status) =>
  fc.record({
    status: fc.constant(status),
    archived: fc.oneof(
      { arbitrary: fc.constantFrom("absent", "null"), weight: 3 },
      { arbitrary: fc.constant("set"), weight: 1 },
    ),
    currency: fc.constantFrom("EUR", "USD", "usd", "GBP"),
    invoices:
      status === "draft"
        ? fc.array(invoice(fc.constantFrom("draft", "void")), { maxLength: 2 })
        : fc.array(invoice(sentInvoiceStatus), { minLength: 1, maxLength: 3 }),
    lines: fc.array(line, { minLength: 1, maxLength: 4 }),
  }),
);

type Campaign = typeof campaign extends fc.Arbitrary<infer T> ? T : never;

function grossOf(amount: number, creator: CreatorKind) {
  return creator === "nl_vat"
    ? amount + Math.round((amount * 21) / 100)
    : amount;
}

function expectedTotals(campaigns: Campaign[]) {
  const totals: Record<string, number> = {};
  let count = 0;
  for (const c of campaigns) {
    if (c.status === "cancelled" || c.archived === "set") continue;
    const latestPaid = c.invoices.findLast((i) => i.status === "paid");
    if (!latestPaid) continue;
    if ((latestPaid.amountRefunded ?? 0) > 0) continue;
    if ((latestPaid.amountCredited ?? 0) > 0) continue;
    for (const l of c.lines) {
      if (l.transfer === "set" || !l.approved || l.amount <= 0) continue;
      const currency = c.currency.toUpperCase();
      totals[currency] = (totals[currency] ?? 0) + grossOf(l.amount, l.creator);
      count += 1;
    }
  }
  return { count, totals };
}

async function seed(campaigns: Campaign[]) {
  const brand = await seedBrand();
  const creators = {} as Record<CreatorKind, string>;
  for (const kind of Object.keys(CREATORS) as CreatorKind[]) {
    creators[kind] = (
      await seedCreator({
        taxCountry: CREATORS[kind].taxCountry,
        taxIdTypes: [...CREATORS[kind].taxIdTypes],
      })
    ).creatorId;
  }
  let invoiceNumber = 0;
  let transferNumber = 0;
  for (const c of campaigns) {
    const seeded = await seedCampaign(
      brand.brandId,
      c.lines.map((l) => ({
        creatorId: creators[l.creator],
        amountCents: l.amount,
      })),
    );
    await prisma.campaign.update({
      where: { id: seeded.campaignId },
      data: {
        status: c.status,
        ...(c.archived === "null" && { archivedAt: null }),
        ...(c.archived === "set" && { archivedAt: new Date() }),
      },
    });
    for (const [index, i] of c.invoices.entries()) {
      invoiceNumber += 1;
      await prisma.invoice.create({
        data: {
          stripeInvoiceId: `in_pending_${invoiceNumber}`,
          brandId: brand.brandId,
          campaignId: seeded.campaignId,
          currency: c.currency,
          createdAt: new Date(Date.UTC(2026, 0, 1 + index)),
          stripeInvoiceStatus: i.status,
          ...(i.amountRefunded !== undefined && {
            amountRefunded: i.amountRefunded,
          }),
          ...(i.amountCredited !== undefined && {
            amountCredited: i.amountCredited,
          }),
        },
      });
    }
    for (const [index, l] of c.lines.entries()) {
      const lineItemId = seeded.lineItemIds[index];
      if (l.approved) {
        await prisma.deliverable.updateMany({
          where: { lineItemId },
          data: { status: "approved" },
        });
      }
      transferNumber += 1;
      await prisma.payout.create({
        data: {
          campaignId: seeded.campaignId,
          lineItemId,
          currency: c.currency,
          ...(l.transfer === "null" && { stripeTransferId: null }),
          ...(l.transfer === "set" && {
            stripeTransferId: `tr_pending_${transferNumber}`,
          }),
        },
      });
    }
  }
}

describe("pending payouts summary", () => {
  it(
    "sums at gross, per currency, exactly the payouts a release would accept, never those of cancelled or archived campaigns",
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(campaign, { minLength: 1, maxLength: 5 }),
          async (campaigns) => {
            await wipeDatabase();
            await seed(campaigns);

            const summary = await getPendingPayoutsSummary();
            const expected = expectedTotals(campaigns);

            expect(summary.count).toBe(expected.count);
            expect(summary.totalsByCurrency).toEqual(expected.totals);
            const totals = Object.values(expected.totals);
            if (totals.length === 0) {
              expect(summary).toMatchObject({
                total: 0,
                currency: "EUR",
                otherCurrencies: 0,
              });
              return;
            }
            expect(summary.total).toBe(expected.totals[summary.currency]);
            expect(summary.total).toBe(Math.max(...totals));
            expect(summary.otherCurrencies).toBe(totals.length - 1);
          },
        ),
        { numRuns: RUNS },
      );
    },
    Math.max(120_000, RUNS * 4_000),
  );
});
