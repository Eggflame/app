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
import { confirm, expectToast, settle, statusBadge } from "../helpers/ui";
import { deliverPlatformWebhook, stripeEvent } from "../helpers/webhooks";

async function openRowMenu(page: Page, rowText: string): Promise<void> {
  const row = page.getByRole("row").filter({ hasText: rowText });
  await row.getByRole("button", { name: "Open menu" }).click();
}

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
  test("activates a draft campaign, creating and sending the Stripe invoice and seeding payouts", async ({
    page,
    stripe,
  }) => {
    const { brand, campaign, customerId } = await seedBillableCampaign(stripe, {
      amounts: [40_000, 20_000],
    });

    await activateThroughUi(page, campaign.campaignId);
    await expectToast(page, "Campaign activated");

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(statusBadge(page)).toHaveText("active");

    const updated = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(updated.status).toBe("active");

    const invoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId: campaign.campaignId },
    });
    expect(invoice.brandId).toBe(brand.brandId);
    expect(invoice.currency).toBe("EUR");
    expect(invoice.stripeInvoiceStatus).toBe("open");
    expect(invoice.stripeInvoiceId).toMatch(/^in/);
    expect(invoice.stripeInvoiceHostedUrl).toBeTruthy();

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

    expect(await stripe.requestCount(STRIPE_ROUTES.finalizeInvoice)).toBe(1);
    expect(await stripe.requestCount(STRIPE_ROUTES.sendInvoice)).toBe(1);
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
    const { campaign } = await seedBillableCampaign(stripe, {
      amounts: [30_000],
    });

    await activateThroughUi(page, campaign.campaignId);
    await expectToast(page, "Campaign activated");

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

  test("voids the invoice on an active campaign, returning it to draft for a second round", async ({
    page,
    request,
    stripe,
  }) => {
    const { campaign } = await seedBillableCampaign(stripe, {
      amounts: [30_000],
    });

    await activateThroughUi(page, campaign.campaignId);
    await expectToast(page, "Campaign activated");

    const firstInvoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId: campaign.campaignId },
    });

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await page.getByRole("button", { name: "Campaign actions" }).click();
    await confirm(page, {
      trigger: page.getByRole("menuitem", { name: "Void invoice" }),
      title: "Void the brand invoice?",
      confirm: "Void invoice",
    });
    await expectToast(page, "Invoice voided, campaign back in draft");

    const reverted = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(reverted.status).toBe("draft");
    expect(
      await prisma.payout.count({ where: { campaignId: campaign.campaignId } }),
    ).toBe(0);

    const voided = await prisma.invoice.findUniqueOrThrow({
      where: { id: firstInvoice.id },
    });
    expect(voided.stripeInvoiceStatus).toBe("void");
    expect(voided.stripeInvoiceVoidedAt).not.toBeNull();

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(statusBadge(page)).toHaveText("draft");
    await expect(
      page.getByRole("link", {
        name: `Invoice ${firstInvoice.stripeInvoiceNumber}`,
      }),
    ).toBeVisible();

    await settle(async () => {
      const description = page.getByPlaceholder("e.g. reel + 2 stories");
      await description.fill("Second round reel");
      await expect(description).toHaveValue("Second round reel");
    });
    await page.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "Campaign updated successfully");

    await activateThroughUi(page, campaign.campaignId);
    await expectToast(page, "Campaign activated");

    const invoices = await prisma.invoice.findMany({
      where: { campaignId: campaign.campaignId },
      orderBy: { createdAt: "asc" },
    });
    expect(invoices).toHaveLength(2);
    expect(invoices[0].stripeInvoiceStatus).toBe("void");
    expect(invoices[1].stripeInvoiceStatus).toBe("open");
    expect(invoices[1].stripeInvoiceId).not.toBe(firstInvoice.stripeInvoiceId);

    const lineItems = await prisma.campaignLineItem.findMany({
      where: { campaignId: campaign.campaignId },
    });
    expect(lineItems.map((li) => li.description)).toEqual([
      "Second round reel",
    ]);

    const redelivery = await deliverPlatformWebhook(
      request,
      stripeEvent("invoice.voided", {
        id: firstInvoice.stripeInvoiceId,
        object: "invoice",
        status: "void",
      }),
    );
    expect(redelivery.status()).toBe(200);

    const stillActive = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(stillActive.status).toBe("active");
    expect(
      await prisma.payout.count({ where: { campaignId: campaign.campaignId } }),
    ).toBe(1);
  });
});

test.describe("campaign row menu", () => {
  test("duplicates a campaign from the table row menu", async ({ page }) => {
    const brand = await seedBrand();
    const creatorA = await seedCreator({ name: "Duplicate Creator A" });
    const creatorB = await seedCreator({ name: "Duplicate Creator B" });
    const campaign = await seedCampaign(
      brand.brandId,
      [
        {
          creatorId: creatorA.creatorId,
          description: "Launch reel",
          amountCents: 40_000,
        },
        {
          creatorId: creatorB.creatorId,
          description: "Launch story",
          amountCents: 15_000,
        },
      ],
      { brief: "Promote the launch" },
    );
    await prisma.campaign.update({
      where: { id: campaign.campaignId },
      data: { referenceId: "PO-123", platformFeeAmount: 2_500 },
    });

    await page.goto("/admin/campaigns");
    await openRowMenu(page, campaign.name);
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await expectToast(page, "Campaign duplicated");

    await page.waitForURL(/\/admin\/campaigns\/[^/]+$/);
    const newCampaignId = new URL(page.url()).pathname.split("/").pop();
    if (!newCampaignId) throw new Error("Missing new campaign id in URL");
    expect(newCampaignId).not.toBe(campaign.campaignId);

    await expect(
      page.getByRole("main").getByRole("heading", {
        name: `${campaign.name} (copy)`,
      }),
    ).toBeVisible();
    await expect(statusBadge(page)).toHaveText("draft");

    const duplicated = await prisma.campaign.findUniqueOrThrow({
      where: { id: newCampaignId },
      include: {
        lineItems: {
          include: { deliverable: true },
          orderBy: { amount: "desc" },
        },
      },
    });

    expect(duplicated.name).toBe(`${campaign.name} (copy)`);
    expect(duplicated.brief).toBe("Promote the launch");
    expect(duplicated.status).toBe("draft");
    expect(duplicated.brandId).toBe(brand.brandId);
    expect(duplicated.referenceId).toBeNull();
    expect(duplicated.internalNotes).toBeNull();
    expect(duplicated.platformFeeAmount).toBe(2_500);

    expect(duplicated.lineItems).toHaveLength(2);
    expect(duplicated.lineItems[0]).toMatchObject({
      description: "Launch reel",
      amount: 40_000,
      creatorId: creatorA.creatorId,
    });
    expect(duplicated.lineItems[1]).toMatchObject({
      description: "Launch story",
      amount: 15_000,
      creatorId: creatorB.creatorId,
    });
    for (const lineItem of duplicated.lineItems) {
      expect(lineItem.deliverable?.status).toBe("pending");
      expect(lineItem.deliverable?.publishedUrl).toBeNull();
    }

    expect(
      await prisma.invoice.count({ where: { campaignId: newCampaignId } }),
    ).toBe(0);
    expect(
      await prisma.payout.count({ where: { campaignId: newCampaignId } }),
    ).toBe(0);
    expect(
      await prisma.trackedLink.count({
        where: { deliverable: { lineItem: { campaignId: newCampaignId } } },
      }),
    ).toBe(0);

    const original = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(original.referenceId).toBe("PO-123");
  });

  test("deletes a draft campaign from the row menu, but hides delete on active campaigns", async ({
    page,
    stripe,
  }) => {
    const { campaign: activeCampaign } = await seedBillableCampaign(stripe, {
      amounts: [30_000],
    });
    await activateThroughUi(page, activeCampaign.campaignId);
    await expectToast(page, "Campaign activated");

    const brand = await seedBrand();
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    const draftCampaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);

    await page.goto("/admin/campaigns");

    await openRowMenu(page, activeCampaign.name);
    await expect(
      page.getByRole("menuitem", { name: "Duplicate" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Delete" }),
    ).not.toBeVisible();
    await page.keyboard.press("Escape");

    await openRowMenu(page, draftCampaign.name);
    await confirm(page, {
      trigger: page.getByRole("menuitem", { name: "Delete" }),
      title: "Delete this campaign?",
      confirm: "Delete campaign",
    });
    await expectToast(page, "Campaign deleted successfully");

    expect(
      await prisma.campaign.findUnique({
        where: { id: draftCampaign.campaignId },
      }),
    ).toBeNull();
  });
});
