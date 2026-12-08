import { type Browser, expect } from "@playwright/test";
import { CONTEXT_OPTIONS } from "../setup/sandbox";
import { prisma } from "./db";
import { seedBrand, seedCampaign, uniqueSuffix } from "./seed";
import { waitForHydration } from "./ui";

const PASSWORD = "Creator-Pass1!";

export async function signInAsInvitedCreator(browser: Browser, email: string) {
  const invitation = await prisma.verification.findFirstOrThrow({
    where: {
      identifier: { startsWith: "magic-link:" },
      value: { contains: `"email":"${email}"` },
    },
  });
  const token = invitation.identifier.slice("magic-link:".length);

  const context = await browser.newContext(CONTEXT_OPTIONS);
  const page = await context.newPage();
  await page.goto(
    `/api/auth/magic-link/verify?token=${token}&callbackURL=${encodeURIComponent("/set-password")}&errorCallbackURL=${encodeURIComponent("/invitation-expired")}`,
  );
  await waitForHydration(page);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Set Password" }).click();
  await expect(page).toHaveURL(/\/creator$/, { timeout: 15_000 });
  await waitForHydration(page);

  return { context, page };
}

export interface SeededCreatorWork {
  brandName: string;
  campaignName: string;
  draftCampaignName: string;
  paidDeliverable: string;
  processingDeliverable: string;
  pendingDeliverable: string;
  invoicePdf: string;
}

export async function seedCreatorWork(
  creatorId: string,
): Promise<SeededCreatorWork> {
  const suffix = uniqueSuffix();
  const brand = await seedBrand({ name: `Work Brand ${suffix}` });
  const paidDeliverable = `Launch video ${suffix}`;
  const processingDeliverable = `Newsletter ${suffix}`;
  const pendingDeliverable = `Short ${suffix}`;

  const campaign = await seedCampaign(
    brand.brandId,
    [
      { creatorId, description: paidDeliverable, amountCents: 120_000 },
      { creatorId, description: processingDeliverable, amountCents: 75_000 },
      { creatorId, description: pendingDeliverable, amountCents: 50_000 },
    ],
    { name: `Work Campaign ${suffix}` },
  );
  const draft = await seedCampaign(
    brand.brandId,
    [{ creatorId, description: `Draft work ${suffix}` }],
    { name: `Draft Campaign ${suffix}` },
  );

  await prisma.campaign.update({
    where: { id: campaign.campaignId },
    data: { status: "active", activatedAt: new Date() },
  });

  const [paidLineItemId, processingLineItemId, pendingLineItemId] =
    campaign.lineItemIds;
  await prisma.deliverable.updateMany({
    where: { lineItemId: { in: [paidLineItemId, processingLineItemId] } },
    data: { status: "approved", approvedAt: new Date() },
  });

  const creator = await prisma.creator.findUniqueOrThrow({
    where: { id: creatorId },
  });
  const invoicePdf = `https://fake.stripe.local/invoices/${suffix}.pdf`;
  const paid = await prisma.payout.create({
    data: {
      campaignId: campaign.campaignId,
      lineItemId: paidLineItemId,
      currency: campaign.currency,
      stripeTransferId: `tr_${suffix}`,
      stripeTransferAmount: 120_000,
      stripeTransferCurrency: "eur",
      stripeTransferCreatedAt: new Date(),
      creatorCurrencyAmount: 120_000,
      creatorCurrency: "eur",
    },
  });
  await prisma.selfBilledInvoice.create({
    data: {
      stripeInvoiceId: `in_${suffix}`,
      stripeAccountId: creator.stripeAccountId ?? `acct_${suffix}`,
      payoutId: paid.id,
      campaignId: campaign.campaignId,
      creatorId,
      stripeInvoicePdf: invoicePdf,
    },
  });
  await prisma.payout.createMany({
    data: [processingLineItemId, pendingLineItemId].map((lineItemId) => ({
      campaignId: campaign.campaignId,
      lineItemId,
      currency: campaign.currency,
    })),
  });

  return {
    brandName: brand.name,
    campaignName: campaign.name,
    draftCampaignName: draft.name,
    paidDeliverable,
    processingDeliverable,
    pendingDeliverable,
    invoicePdf,
  };
}
