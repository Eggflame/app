import type { APIRequestContext, Locator, Page } from "@playwright/test";
import {
  type FakeStripeClient,
  type RecordedRequest,
  STRIPE_ROUTES,
} from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedCreator, seedPayoutScenario } from "../helpers/seed";
import { confirm, detailRow, expectToast, tabPanel } from "../helpers/ui";
import {
  connectAccountNotification,
  deliverConnectWebhook,
} from "../helpers/webhooks";

async function releaseThroughUi(
  page: Page,
  creatorName: string,
): Promise<void> {
  await creatorRow(page, creatorName)
    .getByRole("button", { name: /^Actions for / })
    .click();
  await confirm(page, {
    trigger: page.getByRole("menuitem", { name: "Release payout" }),
    title: `Release ${creatorName}'s payout?`,
    confirm: "Release now",
  });
}

/**
 * Payout rows live in the campaign detail page's Payouts tab, which every
 * spec here opens through `?tab=payouts`. Inactive tab panels stay mounted,
 * so scoping to the panel keeps the creator name from also matching the
 * deliverable row carrying it.
 */
function creatorRow(page: Page, creatorName: string): Locator {
  return tabPanel(page, "payouts")
    .getByRole("row")
    .filter({ hasText: creatorName });
}

test.describe("self-billed invoices", () => {
  test("issues a paid self-billed invoice when a payout is released", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
    });
    const { creator } = scenario;

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}?tab=payouts`,
    );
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
      tabPanel(page, "payouts").getByText("Released · self-billed", {
        exact: true,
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

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}?tab=payouts`,
    );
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
    await creatorRow(page, scenario.creator.name)
      .getByRole("button", { name: /^Actions for / })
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

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}?tab=payouts`,
    );

    const row = creatorRow(page, creator.name);
    await expect(row).toContainText("≈");
    await expect(row).toContainText("550");
  });
});

test.describe("self-billed invoice VAT treatment", () => {
  async function seedAndSyncCreator(
    stripe: FakeStripeClient,
    request: APIRequestContext,
    options: {
      country: string;
      businessIdNumberTypes?: string[];
      individualIdNumberTypes?: string[];
    },
  ) {
    const accountId = await stripe.seedConnectAccount({
      verified: true,
      country: options.country,
      businessIdNumberTypes: options.businessIdNumberTypes,
      individualIdNumberTypes: options.individualIdNumberTypes,
    });
    const creator = await seedCreator({ stripeAccountId: accountId });

    const response = await deliverConnectWebhook(
      request,
      connectAccountNotification("v2.core.account.updated", accountId),
    );
    expect(response.ok()).toBeTruthy();

    await expect
      .poll(async () => {
        const row = await prisma.creator.findUniqueOrThrow({
          where: { id: creator.creatorId },
        });
        return { taxCountry: row.taxCountry, taxIdTypes: row.taxIdTypes };
      })
      .toEqual({
        taxCountry: options.country.toUpperCase(),
        taxIdTypes: [
          ...(options.businessIdNumberTypes ?? []),
          ...(options.individualIdNumberTypes ?? []),
        ],
      });

    return { ...creator, stripeAccountId: accountId };
  }

  async function releaseAndCaptureInvoiceRequests(
    page: Page,
    stripe: FakeStripeClient,
    { campaignId, creatorName }: { campaignId: string; creatorName: string },
  ): Promise<{
    invoice: RecordedRequest["input"];
    item: RecordedRequest["input"];
  }> {
    await page.goto(`/admin/campaigns/${campaignId}?tab=payouts`);
    await releaseThroughUi(page, creatorName);
    await expectToast(page, `Released payout to ${creatorName}`, {
      timeout: 30_000,
    });

    const invoice = await stripe.lastRequest(STRIPE_ROUTES.createInvoice);
    const item = await stripe.lastRequest(STRIPE_ROUTES.createInvoiceItem);
    return { invoice: invoice?.input ?? {}, item: item?.input ?? {} };
  }

  test("charges 21% VAT for a Dutch business creator with a VAT registration", async ({
    page,
    request,
    stripe,
  }) => {
    const creator = await seedAndSyncCreator(stripe, request, {
      country: "nl",
      businessIdNumberTypes: ["nl_kvk", "nl_vat"],
    });
    // Net line item 500 EUR. Exclusive nl_vat grosses it up by 21% for the
    // Transfer (605 EUR), then the self-billed invoice line posts that 605 EUR
    // with the inclusive tax rate, so the total equals the Transfer.
    const scenario = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
      creator,
      amountCents: 50_000,
    });

    const { invoice, item } = await releaseAndCaptureInvoiceRequests(
      page,
      stripe,
      { campaignId: scenario.campaign.campaignId, creatorName: creator.name },
    );

    expect(invoice).toMatchObject({
      footer:
        "Self-billing. Invoice issued by the customer on behalf of the supplier.",
      metadata: { vat_treatment: "nl_vat" },
      rendering: { amount_tax_display: "exclude_tax" },
    });
    expect(item.amount).toBe("60500");
    expect(item.tax_rates).toEqual([expect.stringMatching(/^txr_/)]);

    expect(
      await stripe.lastRequest(STRIPE_ROUTES.createTransfer),
    ).toMatchObject({
      input: { destination: creator.stripeAccountId, amount: "60500" },
    });

    const selfBilled = await prisma.selfBilledInvoice.findUniqueOrThrow({
      where: { payoutId: scenario.payoutId },
    });
    expect(selfBilled.stripeInvoiceStatus).toBe("paid");
    expect(selfBilled.stripeInvoiceAmount).toBe(60_500);
    expect(selfBilled.stripeInvoiceTax).toBe(10_500);

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page.getByRole("heading", { name: "Payout", exact: true }),
    ).toBeVisible();
    await expect(detailRow(page, "Creator amount")).toContainText("500.00");
    await expect(detailRow(page, "Creator VAT")).toContainText("105.00");
    await expect(detailRow(page, "Gross amount")).toContainText("605.00");
    await expect(detailRow(page, "Net")).toContainText("500.00");
    await expect(detailRow(page, "VAT")).toContainText("105.00");
    await expect(detailRow(page, "Total")).toContainText("605.00");
  });

  test("reverse-charges a German business creator with a VAT registration", async ({
    page,
    request,
    stripe,
  }) => {
    const creator = await seedAndSyncCreator(stripe, request, {
      country: "de",
      businessIdNumberTypes: ["de_vat"],
    });
    const scenario = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
      creator,
    });

    const { invoice, item } = await releaseAndCaptureInvoiceRequests(
      page,
      stripe,
      { campaignId: scenario.campaign.campaignId, creatorName: creator.name },
    );

    expect(invoice).toMatchObject({
      footer:
        "Self-billing. Invoice issued by the customer on behalf of the supplier. VAT reverse charge: VAT to be accounted for by the recipient.",
      metadata: { vat_treatment: "reverse_charge" },
    });
    expect(item.tax_rates).toBeUndefined();
  });

  test("charges no VAT for a Dutch individual creator", async ({
    page,
    request,
    stripe,
  }) => {
    const creator = await seedAndSyncCreator(stripe, request, {
      country: "nl",
      individualIdNumberTypes: ["nl_bsn"],
    });
    const scenario = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
      creator,
    });

    const { invoice, item } = await releaseAndCaptureInvoiceRequests(
      page,
      stripe,
      { campaignId: scenario.campaign.campaignId, creatorName: creator.name },
    );

    expect(invoice).toMatchObject({
      footer:
        "Self-billing. Invoice issued by the customer on behalf of the supplier.",
      metadata: { vat_treatment: "none" },
    });
    expect(item.tax_rates).toBeUndefined();
  });

  test("issues the inclusive NL VAT treatment for a linked transfer that includes VAT", async ({
    page,
    request,
    stripe,
  }) => {
    const creator = await seedAndSyncCreator(stripe, request, {
      country: "nl",
      businessIdNumberTypes: ["nl_kvk", "nl_vat"],
    });
    const scenario = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
      creator,
      amountCents: 50_000,
    });
    const transferId = await stripe.seedTransfer({
      destination: creator.stripeAccountId,
      amount: 60_500,
      currency: "eur",
    });

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    const main = page.getByRole("main");
    await main.getByPlaceholder("tr_...").fill(transferId);
    await main
      .getByRole("checkbox", { name: "Amount includes 21% VAT" })
      .check();
    await main.getByRole("button", { name: "Link", exact: true }).click();
    await expectToast(page, "Transfer linked");

    expect(
      (await stripe.lastRequest(STRIPE_ROUTES.createInvoice))?.input,
    ).toMatchObject({ metadata: { vat_treatment: "nl_vat_inclusive" } });
    expect(
      (await stripe.lastRequest(STRIPE_ROUTES.createInvoiceItem))?.input,
    ).toMatchObject({ amount: "60500" });

    const selfBilled = await prisma.selfBilledInvoice.findUniqueOrThrow({
      where: { payoutId: scenario.payoutId },
    });
    expect(selfBilled.stripeInvoiceAmount).toBe(60_500);
    expect(selfBilled.stripeInvoiceTax).toBe(10_500);
  });
});
