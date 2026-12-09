import { describe, expect, it } from "vitest";
import {
  createSelfBilledInvoice,
  SelfBilledInvoiceExistsError,
} from "@/features/self-billed-invoices/db";
import { asCents } from "@/lib/money";
import { prisma } from "../../helpers/db";
import { releasablePayout } from "../payouts/scenario";

async function row(payoutId: string, stripeInvoiceId: string) {
  const payout = await prisma.payout.findUniqueOrThrow({
    where: { id: payoutId },
    include: { lineItem: true },
  });
  return {
    stripeInvoiceId,
    stripeAccountId: "acct_seeded",
    payoutId,
    campaignId: payout.campaignId,
    creatorId: payout.lineItem?.creatorId ?? "",
    stripeInvoiceNumber: null,
    stripeInvoiceStatus: "draft",
    stripeInvoiceAmount: asCents(50_000),
    stripeInvoiceCurrency: "eur",
    stripeInvoiceHostedUrl: null,
    stripeInvoicePdf: null,
    stripeInvoicePaidAt: null,
    stripeInvoiceTax: null,
  };
}

describe("storing a self-billed invoice", () => {
  it("keeps one row per payout and names the payout that already has one", async () => {
    const { payoutId } = await releasablePayout();
    await createSelfBilledInvoice(await row(payoutId, "in_first"));

    const second = createSelfBilledInvoice(await row(payoutId, "in_second"));

    await expect(second).rejects.toBeInstanceOf(SelfBilledInvoiceExistsError);
    await expect(second).rejects.toMatchObject({
      name: "SelfBilledInvoiceExistsError",
    });
    await expect(second).rejects.toThrow(
      `Payout ${payoutId} already has a self-billed invoice`,
    );
    expect(await prisma.selfBilledInvoice.findMany()).toEqual([
      expect.objectContaining({ payoutId, stripeInvoiceId: "in_first" }),
    ]);
  });

  it("passes on a clash with another payout's Stripe invoice as it is", async () => {
    const first = await releasablePayout();
    const second = await releasablePayout();
    await createSelfBilledInvoice(await row(first.payoutId, "in_shared"));

    const clash = createSelfBilledInvoice(
      await row(second.payoutId, "in_shared"),
    );

    await expect(clash).rejects.toMatchObject({ code: "P2002" });
    await expect(clash).rejects.not.toBeInstanceOf(
      SelfBilledInvoiceExistsError,
    );
  });
});
