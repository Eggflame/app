import { expect, type Page, test } from "@playwright/test";
import { FakeStripeClient, STRIPE_ROUTES } from "../fakes";
import {
  applySessionCookies,
  type SessionCookie,
  signInAsAdmin,
} from "../helpers/auth";
import {
  prisma,
  seedBrand,
  seedCampaign,
  seedCreator,
  seedCreatorWithVerifiedConnect,
} from "../helpers/seed";

const stripe = new FakeStripeClient();

async function activateThroughUi(
  page: Page,
  campaignId: string,
): Promise<void> {
  await page.goto(`/admin/campaigns/${campaignId}`);
  await page.getByRole("button", { name: "Activate campaign" }).click();
  await page.getByRole("button", { name: "Activate", exact: true }).click();
}

function statusBadge(page: Page, headingName: string, status: string) {
  return page
    .getByRole("heading", { name: headingName })
    .locator("..")
    .getByText(status, { exact: true });
}

test.describe("campaign lifecycle", () => {
  let cookies: SessionCookie[];

  test.beforeAll(async () => {
    await stripe.reset();
    cookies = await signInAsAdmin();
  });

  test.beforeEach(async ({ context }) => {
    await applySessionCookies(context, cookies);
  });

  test("activates a draft campaign, creating the draft Stripe invoice and payouts", async ({
    page,
  }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId, amountCents: 40_000 },
      { creatorId: creator.creatorId, amountCents: 20_000 },
    ]);

    await activateThroughUi(page, campaign.campaignId);
    await expect(
      page.getByText("Campaign activated", { exact: true }),
    ).toBeVisible({
      timeout: 15_000,
    });

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(statusBadge(page, campaign.name, "active")).toBeVisible();
    await expect(
      page.getByRole("main").getByText("Draft invoice").first(),
    ).toBeVisible();
    await expect(
      page.getByRole("main").getByText("Finalize & send the invoice"),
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

    const invoiceCreate = (
      await stripe.requests(STRIPE_ROUTES.createInvoice)
    ).find((request) => request.input.customer === customerId);
    expect(invoiceCreate).toBeDefined();
    expect(invoiceCreate?.input.currency).toBe("eur");
    expect(invoiceCreate?.input.collection_method).toBe("send_invoice");
    expect(invoiceCreate?.injectedFailure).toBe(false);

    const itemCreate = (
      await stripe.requests(STRIPE_ROUTES.createInvoiceItem)
    ).find((request) => request.input.customer === customerId);
    expect(itemCreate).toBeDefined();
    expect(itemCreate?.input.amount).toBe("60000");
    expect(itemCreate?.input.description).toBe(campaign.name);

    const finalizeCalls = (
      await stripe.requests(STRIPE_ROUTES.finalizeInvoice)
    ).filter(
      (request) =>
        request.path === `/v1/invoices/${invoice.stripeInvoiceId}/finalize`,
    );
    expect(finalizeCalls).toHaveLength(0);
  });

  test("blocks activation when the brand has no Stripe customer", async ({
    page,
  }) => {
    const brand = await seedBrand();
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);

    await activateThroughUi(page, campaign.campaignId);
    await expect(
      page.getByText("Brand does not have a Stripe customer set up"),
    ).toBeVisible({ timeout: 15_000 });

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
  }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreator();
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);

    await activateThroughUi(page, campaign.campaignId);
    await expect(
      page.getByText(
        `Creator "${creator.name}" does not have a Stripe account`,
      ),
    ).toBeVisible({ timeout: 15_000 });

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
  }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    await prisma.brand.update({
      where: { id: brand.brandId },
      data: { autoFinalizeInvoices: true },
    });
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId, amountCents: 30_000 },
    ]);

    await activateThroughUi(page, campaign.campaignId);
    await expect(
      page.getByText("Campaign activated", { exact: true }),
    ).toBeVisible({
      timeout: 15_000,
    });

    const invoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId: campaign.campaignId },
    });
    expect(invoice.stripeInvoiceStatus).toBe("open");

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await page.getByRole("button", { name: "Campaign actions" }).click();
    await page.getByRole("menuitem", { name: "Cancel campaign" }).click();
    await page.getByRole("button", { name: "Cancel campaign" }).click();
    await expect(page.getByText("Campaign cancelled").first()).toBeVisible({
      timeout: 15_000,
    });

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(statusBadge(page, campaign.name, "cancelled")).toBeVisible();
    await expect(
      page
        .getByRole("main")
        .getByText("The brand invoice was voided in Stripe", {
          exact: false,
        }),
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

    const voidCall = (await stripe.requests(STRIPE_ROUTES.voidInvoice)).find(
      (request) =>
        request.path === `/v1/invoices/${invoice.stripeInvoiceId}/void`,
    );
    expect(voidCall).toBeDefined();
    expect(voidCall?.injectedFailure).toBe(false);
  });
});
