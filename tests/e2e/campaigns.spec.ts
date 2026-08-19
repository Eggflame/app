import type { Page } from "@playwright/test";
import { STRIPE_ROUTES } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import {
  seedBillableCampaign,
  seedBrand,
  seedCampaign,
  seedCreator,
  seedCreatorWithVerifiedConnect,
} from "../helpers/seed";
import { confirm, expectToast, statusBadge } from "../helpers/ui";

async function activateThroughUi(
  page: Page,
  campaignId: string,
): Promise<void> {
  await page.goto(`/admin/campaigns/${campaignId}`);
  await confirm(page, {
    trigger: page.getByRole("button", { name: "Activate campaign" }),
    confirm: "Activate",
    exact: true,
  });
}

test.describe("campaign lifecycle", () => {
  test("activates a draft campaign, creating the draft Stripe invoice and payouts", async ({
    page,
    stripe,
  }) => {
    const { brand, campaign, customerId } = await seedBillableCampaign(stripe, {
      amounts: [40_000, 20_000],
    });

    await activateThroughUi(page, campaign.campaignId);
    await expectToast(page, "Campaign activated", { timeout: 30_000 });

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(statusBadge(page)).toHaveText("active");
    await expect(
      page.getByRole("main").getByText("Draft invoice").first(),
    ).toBeVisible();
    await expect(
      page.getByRole("main").getByText("Finalize the invoice"),
    ).toBeVisible();

    const updated = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(updated.status).toBe("active");

    const invoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId: campaign.campaignId },
    });
    expect(invoice.brandId).toBe(brand.brandId);
    expect(invoice.currency).toBe("EUR");
    expect(invoice.stripeInvoiceStatus).toBe("draft");
    expect(invoice.stripeInvoiceId).toMatch(/^in/);

    const payouts = await prisma.payout.findMany({
      where: { campaignId: campaign.campaignId },
    });
    expect(payouts).toHaveLength(2);
    expect(payouts.every((payout) => payout.stripeTransferId === null)).toBe(
      true,
    );
    expect(payouts.every((payout) => payout.currency === "EUR")).toBe(true);

    expect(await stripe.lastRequest(STRIPE_ROUTES.createInvoice)).toMatchObject(
      {
        injectedFailure: false,
        input: {
          customer: customerId,
          currency: "eur",
          collection_method: "send_invoice",
        },
      },
    );

    expect(
      await stripe.lastRequest(STRIPE_ROUTES.createInvoiceItem),
    ).toMatchObject({
      input: {
        customer: customerId,
        amount: "60000",
        description: campaign.name,
      },
    });

    expect(await stripe.requestCount(STRIPE_ROUTES.finalizeInvoice)).toBe(0);
  });

  test("blocks activation when the brand has no Stripe customer", async ({
    page,
    stripe,
  }) => {
    const brand = await seedBrand();
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);

    await activateThroughUi(page, campaign.campaignId);
    await expectToast(page, "Brand does not have a Stripe customer set up");

    const unchanged = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(unchanged.status).toBe("draft");
    expect(
      await prisma.invoice.count({
        where: { campaignId: campaign.campaignId },
      }),
    ).toBe(0);
    expect(
      await prisma.payout.count({ where: { campaignId: campaign.campaignId } }),
    ).toBe(0);
  });

  test("blocks activation when a creator has no Stripe account", async ({
    page,
    stripe,
  }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreator();
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);

    await activateThroughUi(page, campaign.campaignId);
    await expectToast(
      page,
      `Creator "${creator.name}" does not have a Stripe account`,
    );

    const unchanged = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(unchanged.status).toBe("draft");
    expect(
      await prisma.invoice.count({
        where: { campaignId: campaign.campaignId },
      }),
    ).toBe(0);
  });

  test("cancels an active campaign, voiding the open invoice and removing payouts", async ({
    page,
    stripe,
  }) => {
    const { brand, campaign } = await seedBillableCampaign(stripe, {
      amounts: [30_000],
    });
    await prisma.brand.update({
      where: { id: brand.brandId },
      data: { autoFinalizeInvoices: true },
    });

    await activateThroughUi(page, campaign.campaignId);
    await expectToast(page, "Campaign activated", { timeout: 30_000 });

    const invoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId: campaign.campaignId },
    });
    expect(invoice.stripeInvoiceStatus).toBe("open");

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await page.getByRole("button", { name: "Campaign actions" }).click();
    await confirm(page, {
      trigger: page.getByRole("menuitem", { name: "Cancel campaign" }),
      confirm: "Cancel campaign",
    });
    await expectToast(page, "Campaign cancelled");

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(statusBadge(page)).toHaveText("cancelled");
    await expect(
      page
        .getByRole("main")
        .getByText("Campaign cancelled", { exact: true })
        .first(),
    ).toBeVisible();

    const cancelled = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(cancelled.status).toBe("cancelled");

    const voidedInvoice = await prisma.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
    });
    expect(voidedInvoice.stripeInvoiceStatus).toBe("void");

    expect(
      await prisma.payout.count({ where: { campaignId: campaign.campaignId } }),
    ).toBe(0);

    expect(await stripe.lastRequest(STRIPE_ROUTES.voidInvoice)).toMatchObject({
      path: `/v1/invoices/${invoice.stripeInvoiceId}/void`,
      injectedFailure: false,
    });
  });
});
