import type { Locator, Page } from "@playwright/test";
import { STRIPE_ROUTES } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedCreator, seedPayoutScenario } from "../helpers/seed";
import { confirm, expectToast } from "../helpers/ui";

async function releaseThroughUi(
  page: Page,
  creatorName: string,
): Promise<void> {
  await page
    .getByRole("button", { name: `Actions for ${creatorName}` })
    .click();
  await confirm(page, {
    trigger: page.getByRole("menuitem", { name: "Release payout" }),
    confirm: "Release now",
  });
}

function creatorReceivesValue(page: Page): Locator {
  return page.getByTestId("creator-receives");
}

test.describe("self-billed invoices", () => {
  test.beforeAll(async () => {
    await prisma.fxRate.upsert({
      where: { base: "EUR" },
      update: { rates: { USD: 1.1 }, fetchedAt: new Date() },
      create: { base: "EUR", rates: { USD: 1.1 } },
    });
  });

  test("issues a paid self-billed invoice when a payout is released", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
    });
    const { creator } = scenario;

    await page.goto(`/admin/campaigns/${scenario.campaign.campaignId}`);
    await releaseThroughUi(page, creator.name);
    await expectToast(page, `Released payout to ${creator.name}`, {
      timeout: 30_000,
    });

    const released = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
    });
    expect(released.stripeTransferId).toMatch(/^tr/);
    expect(released.selfBillingStatus).toBe("issued");
    expect(released.creatorCurrency).toBe("eur");
    expect(released.creatorCurrencyAmount).toBe(50_000);

    const selfBilled = await prisma.selfBilledInvoice.findUniqueOrThrow({
      where: { payoutId: scenario.payoutId },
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

    expect(
      await stripe.lastRequest(STRIPE_ROUTES.createTransfer),
    ).toMatchObject({
      injectedFailure: false,
      input: { destination: creator.stripeAccountId, amount: "50000" },
    });

    expect(
      await stripe.lastRequest(STRIPE_ROUTES.createInvoiceItem),
    ).toMatchObject({
      stripeAccount: creator.stripeAccountId,
      input: {
        amount: "50000",
        customer: updatedCreator.stripeBuyerCustomerId,
      },
    });

    expect(await stripe.lastRequest(STRIPE_ROUTES.payInvoice)).toMatchObject({
      path: `/v1/invoices/${selfBilled.stripeInvoiceId}/pay`,
    });

    await page.reload();
    await expect(
      page.getByRole("button", {
        name: "Self-billed: Self-billed invoice issued",
      }),
    ).toBeVisible();
  });

  test("marks the payout retryable when issuance fails and recovers via retry", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
    });

    await stripe.failNext(STRIPE_ROUTES.createInvoiceItem);

    await page.goto(`/admin/campaigns/${scenario.campaign.campaignId}`);
    await releaseThroughUi(page, scenario.creator.name);
    await expectToast(
      page,
      "Transfer succeeded but the self-billed invoice could not be issued. The payout is marked retryable.",
      { timeout: 30_000 },
    );

    const failed = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
    });
    expect(failed.stripeTransferId).toMatch(/^tr/);
    expect(failed.selfBillingStatus).toBe("failed");
    expect(
      await prisma.selfBilledInvoice.findUnique({
        where: { payoutId: scenario.payoutId },
      }),
    ).toBeNull();

    expect(
      await prisma.notification.findFirst({
        where: { type: "self_billing_failed", entityId: scenario.payoutId },
      }),
    ).not.toBeNull();

    await page.reload();
    await page
      .getByRole("button", { name: `Actions for ${scenario.creator.name}` })
      .click();
    await page
      .getByRole("menuitem", { name: "Retry self-billed invoice" })
      .click();
    await expectToast(page, "Self-billed invoice issued", { timeout: 30_000 });

    const recovered = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
    });
    expect(recovered.selfBillingStatus).toBe("issued");
    const selfBilled = await prisma.selfBilledInvoice.findUniqueOrThrow({
      where: { payoutId: scenario.payoutId },
    });
    expect(selfBilled.stripeInvoiceStatus).toBe("paid");
    expect(selfBilled.stripeInvoiceAmount).toBe(50_000);
  });

  test("shows an FX estimate for a creator paid in another currency", async ({
    page,
    stripe,
  }) => {
    const creator = await seedCreator({ currency: "USD" });
    const scenario = await seedPayoutScenario(stripe, {
      creator: { ...creator, stripeAccountId: null },
    });

    await page.goto(`/admin/campaigns/${scenario.campaign.campaignId}`);

    const receives = creatorReceivesValue(page);
    await expect(receives).toContainText("≈");
    await expect(receives).toContainText("550");
  });

  test("hides the FX estimate when no rate is available", async ({
    page,
    stripe,
  }) => {
    const creator = await seedCreator({ currency: "GBP" });
    const scenario = await seedPayoutScenario(stripe, {
      creator: { ...creator, stripeAccountId: null },
    });

    await page.goto(`/admin/campaigns/${scenario.campaign.campaignId}`);

    const receives = creatorReceivesValue(page);
    await expect(receives).toHaveText("–");
    await expect(receives).not.toContainText("≈");
  });
});
