import { expect, type Locator, type Page, test } from "@playwright/test";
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
  uniqueSuffix,
} from "../helpers/seed";

const stripe = new FakeStripeClient();

interface ActiveCampaignScenario {
  brandId: string;
  campaignId: string;
  lineItemId: string;
  currency: string;
}

async function seedActiveCampaign(
  creatorId: string,
): Promise<ActiveCampaignScenario> {
  const brand = await seedBrand();
  const campaign = await seedCampaign(brand.brandId, [{ creatorId }]);
  await prisma.campaign.update({
    where: { id: campaign.campaignId },
    data: { status: "active", activatedAt: new Date() },
  });
  return {
    brandId: brand.brandId,
    campaignId: campaign.campaignId,
    lineItemId: campaign.lineItemIds[0],
    currency: campaign.currency,
  };
}

async function seedReleasablePayout(scenario: ActiveCampaignScenario) {
  await prisma.deliverable.updateMany({
    where: { lineItemId: scenario.lineItemId },
    data: { status: "approved" },
  });
  await prisma.invoice.create({
    data: {
      stripeInvoiceId: `in_seed_${uniqueSuffix()}`,
      brandId: scenario.brandId,
      campaignId: scenario.campaignId,
      currency: scenario.currency,
      stripeInvoiceStatus: "paid",
    },
  });
  return await prisma.payout.create({
    data: {
      currency: scenario.currency,
      campaignId: scenario.campaignId,
      lineItemId: scenario.lineItemId,
    },
  });
}

async function releaseThroughUi(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Release", exact: true }).click();
  await page.getByRole("button", { name: "Release now" }).click();
}

function creatorReceivesValue(page: Page): Locator {
  return page
    .getByText("Creator receives")
    .locator("xpath=following-sibling::div");
}

test.describe("self-billed invoices", () => {
  let cookies: SessionCookie[];

  test.beforeAll(async () => {
    await stripe.reset();
    cookies = await signInAsAdmin();
    await prisma.platform.updateMany({
      data: { contactEmail: "billing@eggflame.example" },
    });
    await prisma.fxRate.upsert({
      where: { base: "EUR" },
      update: { rates: { USD: 1.1 }, fetchedAt: new Date() },
      create: { base: "EUR", rates: { USD: 1.1 } },
    });
  });

  test.beforeEach(async ({ context }) => {
    await applySessionCookies(context, cookies);
  });

  test("issues a paid self-billed invoice when a payout is released", async ({
    page,
  }) => {
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    const scenario = await seedActiveCampaign(creator.creatorId);
    const payout = await seedReleasablePayout(scenario);

    await page.goto(`/admin/campaigns/${scenario.campaignId}`);
    await releaseThroughUi(page);
    await expect(
      page.getByText(`Released payout to ${creator.name}`),
    ).toBeVisible({ timeout: 20_000 });

    const released = await prisma.payout.findUniqueOrThrow({
      where: { id: payout.id },
    });
    expect(released.stripeTransferId).toMatch(/^tr/);
    expect(released.selfBillingStatus).toBe("issued");
    expect(released.creatorCurrency).toBe("eur");
    expect(released.creatorCurrencyAmount).toBe(50_000);

    const selfBilled = await prisma.selfBilledInvoice.findUniqueOrThrow({
      where: { payoutId: payout.id },
    });
    expect(selfBilled.stripeAccountId).toBe(creator.stripeAccountId);
    expect(selfBilled.stripeInvoiceNumber).toMatch(/^FAKE-/);
    expect(selfBilled.stripeInvoiceStatus).toBe("paid");
    expect(selfBilled.stripeInvoiceAmount).toBe(50_000);
    expect(selfBilled.stripeInvoiceCurrency).toBe("eur");
    expect(selfBilled.stripeInvoiceHostedUrl).toContain("fake.stripe.local");
    expect(selfBilled.stripeInvoicePaidAt).not.toBeNull();

    const updatedCreator = await prisma.creator.findUniqueOrThrow({
      where: { id: creator.creatorId },
    });
    expect(updatedCreator.stripeBuyerCustomerId).toMatch(/^cus/);

    const transferRequest = (
      await stripe.requests(STRIPE_ROUTES.createTransfer)
    ).find((request) => request.input.destination === creator.stripeAccountId);
    expect(transferRequest).toBeDefined();
    expect(Number(transferRequest?.input.amount)).toBe(50_000);
    expect(transferRequest?.injectedFailure).toBe(false);

    const itemRequest = (
      await stripe.requests(STRIPE_ROUTES.createInvoiceItem)
    ).find((request) => request.stripeAccount === creator.stripeAccountId);
    expect(itemRequest).toBeDefined();
    expect(Number(itemRequest?.input.amount)).toBe(50_000);
    expect(itemRequest?.input.customer).toBe(
      updatedCreator.stripeBuyerCustomerId,
    );

    const payRequest = (await stripe.requests(STRIPE_ROUTES.payInvoice)).find(
      (request) =>
        request.path === `/v1/invoices/${selfBilled.stripeInvoiceId}/pay`,
    );
    expect(payRequest).toBeDefined();

    await page.reload();
    await page.getByRole("button", { name: `Expand ${creator.name}` }).click();
    await expect(
      page.getByRole("link", { name: selfBilled.stripeInvoiceNumber ?? "" }),
    ).toBeVisible();
  });

  test("marks the payout retryable when issuance fails and recovers via retry", async ({
    page,
  }) => {
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    const scenario = await seedActiveCampaign(creator.creatorId);
    const payout = await seedReleasablePayout(scenario);

    await stripe.failNext(STRIPE_ROUTES.createInvoiceItem);

    await page.goto(`/admin/campaigns/${scenario.campaignId}`);
    await releaseThroughUi(page);
    await expect(
      page.getByText(
        "Transfer succeeded but the self-billed invoice could not be issued. The payout is marked retryable.",
      ),
    ).toBeVisible({ timeout: 20_000 });

    const failed = await prisma.payout.findUniqueOrThrow({
      where: { id: payout.id },
    });
    expect(failed.stripeTransferId).toMatch(/^tr/);
    expect(failed.selfBillingStatus).toBe("failed");
    expect(
      await prisma.selfBilledInvoice.findUnique({
        where: { payoutId: payout.id },
      }),
    ).toBeNull();

    const notification = await prisma.notification.findFirst({
      where: { type: "self_billing_failed", entityId: payout.id },
    });
    expect(notification).not.toBeNull();

    await page.reload();
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(page.getByText("Self-billed invoice issued")).toBeVisible({
      timeout: 20_000,
    });

    const recovered = await prisma.payout.findUniqueOrThrow({
      where: { id: payout.id },
    });
    expect(recovered.selfBillingStatus).toBe("issued");
    const selfBilled = await prisma.selfBilledInvoice.findUnique({
      where: { payoutId: payout.id },
    });
    expect(selfBilled?.stripeInvoiceStatus).toBe("paid");
    expect(selfBilled?.stripeInvoiceAmount).toBe(50_000);
  });

  test("shows an FX estimate for a creator paid in another currency", async ({
    page,
  }) => {
    const creator = await seedCreator({ currency: "USD" });
    const scenario = await seedActiveCampaign(creator.creatorId);

    await page.goto(`/admin/campaigns/${scenario.campaignId}`);
    await page.getByRole("button", { name: `Expand ${creator.name}` }).click();

    const receives = creatorReceivesValue(page);
    await expect(receives).toContainText("≈");
    await expect(receives).toContainText("550");
  });

  test("hides the FX estimate when no rate is available", async ({ page }) => {
    const creator = await seedCreator({ currency: "GBP" });
    const scenario = await seedActiveCampaign(creator.creatorId);

    await page.goto(`/admin/campaigns/${scenario.campaignId}`);
    await page.getByRole("button", { name: `Expand ${creator.name}` }).click();

    const receives = creatorReceivesValue(page);
    await expect(receives).toHaveText("–");
    await expect(receives).not.toContainText("≈");
  });
});
