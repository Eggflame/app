import type { Page } from "@playwright/test";
import { type FakeStripeClient, STRIPE_ROUTES } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import {
  type SeedBrandOptions,
  seedBillableCampaign,
  seedBrand,
  seedCampaign,
  seedCreator,
  seedPayoutScenario,
  uniqueSuffix,
} from "../helpers/seed";
import { confirm, expectToast, filterByName, statusBadge } from "../helpers/ui";
import { deliverPlatformWebhook, stripeEvent } from "../helpers/webhooks";

interface SeedListedInvoiceOptions {
  brandName?: string;
  campaignName?: string;
  status?: string;
  amountDueCents?: number;
}

/** A plain invoice row for list-page specs; skips Stripe since only its DB fields render. */
async function seedListedInvoice(options: SeedListedInvoiceOptions = {}) {
  const suffix = uniqueSuffix();
  const brand = await seedBrand({
    name: options.brandName ?? `Seed Brand ${suffix}`,
  });
  const creator = await seedCreator();
  const campaign = await seedCampaign(
    brand.brandId,
    [{ creatorId: creator.creatorId, amountCents: 50_000 }],
    { name: options.campaignName },
  );

  const invoice = await prisma.invoice.create({
    data: {
      stripeInvoiceId: `in_seed_${suffix}`,
      brandId: brand.brandId,
      campaignId: campaign.campaignId,
      currency: campaign.currency,
      stripeInvoiceStatus: options.status ?? "open",
      stripeInvoiceAmountDue: options.amountDueCents ?? 50_000,
    },
  });

  return { brand, campaign, invoice };
}

/** Activation runs through the UI so the invoice under test is the real one. */
async function seedActivatedCampaign(
  page: Page,
  stripe: FakeStripeClient,
  amountCents: number,
) {
  const seeded = await seedBillableCampaign(stripe, { amounts: [amountCents] });

  await page.goto(`/admin/campaigns/${seeded.campaign.campaignId}`);
  await confirm(page, {
    trigger: page.getByRole("button", { name: "Activate campaign" }),
    confirm: "Activate",
    exact: true,
  });
  await expectToast(page, "Campaign activated");

  const invoice = await prisma.invoice.findFirstOrThrow({
    where: { campaignId: seeded.campaign.campaignId },
  });
  return { ...seeded, invoice };
}

test.describe("brand invoices", () => {
  test("sends the invoice to the brand as part of activation", async ({
    page,
    stripe,
  }) => {
    const { campaign, invoice } = await seedActivatedCampaign(
      page,
      stripe,
      75_000,
    );

    await page.goto(`/admin/invoices/${invoice.id}`);
    await expect(statusBadge(page)).toHaveText("Open");
    await expect(
      page.getByRole("main").getByText("Awaiting payment").first(),
    ).toBeVisible();
    await expect(
      page
        .getByRole("main")
        .getByText(/750[.,]00/)
        .first(),
    ).toBeVisible();

    const open = await prisma.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
    });
    expect(open.stripeInvoiceStatus).toBe("open");
    expect(open.stripeInvoiceAmountDue).toBe(75_000);
    expect(open.stripeInvoiceCurrency).toBe("eur");
    expect(open.stripeInvoiceHostedUrl).toContain(invoice.stripeInvoiceId);

    expect(
      await stripe.lastRequest(STRIPE_ROUTES.finalizeInvoice),
    ).toMatchObject({
      path: `/v1/invoices/${invoice.stripeInvoiceId}/finalize`,
    });
    expect(await stripe.lastRequest(STRIPE_ROUTES.sendInvoice)).toMatchObject({
      path: `/v1/invoices/${invoice.stripeInvoiceId}/send`,
    });

    const updateRequest = await stripe.lastRequest(STRIPE_ROUTES.updateInvoice);
    expect(updateRequest).toMatchObject({
      path: `/v1/invoices/${invoice.stripeInvoiceId}`,
    });
    const dueDateSeconds = Number(updateRequest?.input.due_date);
    const expectedDueDate = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
    expect(dueDateSeconds).toBeGreaterThan(expectedDueDate - 60);
    expect(dueDateSeconds).toBeLessThan(expectedDueDate + 60);

    const campaignAfterActivation = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(campaignAfterActivation.status).toBe("active");
  });

  test("activation sets the Stripe due date from the campaign's payment terms, not the brand's", async ({
    page,
    stripe,
  }) => {
    const seeded = await seedBillableCampaign(stripe, {
      brand: { paymentTerms: 45 },
    });
    await prisma.campaign.update({
      where: { id: seeded.campaign.campaignId },
      data: { paymentTermsDays: 14 },
    });

    await page.goto(`/admin/campaigns/${seeded.campaign.campaignId}`);
    await confirm(page, {
      trigger: page.getByRole("button", { name: "Activate campaign" }),
      confirm: "Activate",
      exact: true,
    });
    await expectToast(page, "Campaign activated");

    const invoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId: seeded.campaign.campaignId },
    });
    const updateRequest = await stripe.lastRequest(STRIPE_ROUTES.updateInvoice);
    expect(updateRequest).toMatchObject({
      path: `/v1/invoices/${invoice.stripeInvoiceId}`,
    });
    const dueDateSeconds = Number(updateRequest?.input.due_date);
    const expectedDueDate = Math.floor(Date.now() / 1000) + 14 * 24 * 60 * 60;
    expect(dueDateSeconds).toBeGreaterThan(expectedDueDate - 60);
    expect(dueDateSeconds).toBeLessThan(expectedDueDate + 60);
    expect(invoice.stripeInvoiceDueDate).not.toBeNull();
  });

  test("invoice.paid webhook marks the invoice paid, but the campaign only completes once its payout releases", async ({
    page,
    request,
    stripe,
  }) => {
    const { campaign, invoice } = await seedActivatedCampaign(
      page,
      stripe,
      50_000,
    );

    await prisma.deliverable.updateMany({
      where: { lineItemId: { in: campaign.lineItemIds } },
      data: { status: "approved" },
    });

    const refs = await stripe.payInvoice(invoice.stripeInvoiceId);
    expect(refs.chargeId).toMatch(/^ch/);

    const paidAt = Math.floor(Date.now() / 1000);
    const response = await deliverPlatformWebhook(
      request,
      stripeEvent("invoice.paid", {
        id: invoice.stripeInvoiceId,
        object: "invoice",
        status: "paid",
        currency: "eur",
        amount_due: 50_000,
        amount_paid: 50_000,
        due_date: paidAt + 30 * 24 * 60 * 60,
        hosted_invoice_url: `https://fake.stripe.local/invoices/${invoice.stripeInvoiceId}`,
        invoice_pdf: `https://fake.stripe.local/invoices/${invoice.stripeInvoiceId}.pdf`,
        status_transitions: { paid_at: paidAt },
        lines: { data: [{ description: campaign.name }] },
      }),
    );
    expect(response.status()).toBe(200);

    const paid = await prisma.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
    });
    expect(paid.stripeInvoiceStatus).toBe("paid");
    expect(paid.stripeInvoiceAmountPaid).toBe(50_000);
    expect(paid.stripeInvoicePaidAt).not.toBeNull();

    const stillActive = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(stillActive.status).toBe("active");

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(statusBadge(page)).toHaveText("Active");
    await expect(
      page.getByRole("main").getByText(/Release 1 payout/),
    ).toBeVisible();

    await confirm(page, {
      trigger: page.getByRole("button", { name: /^Release/ }),
      title: "Release 1 payout?",
      confirm: "Release now",
    });
    await expectToast(page, "Released 1 payout");

    const completed = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(completed.status).toBe("completed");

    await expect(statusBadge(page)).toHaveText("Completed");
  });

  test("replacement invoice: bills the brand again after an early payout release and a voided invoice", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe, {
      invoiceStatus: "void",
    });
    await prisma.payout.update({
      where: { id: scenario.payoutId },
      data: { stripeTransferId: "tr_early_release" },
    });
    await prisma.invoice.updateMany({
      where: { campaignId: scenario.campaign.campaignId },
      data: { stripeInvoiceAmountDue: 50_000 },
    });

    await page.goto(`/admin/campaigns/${scenario.campaign.campaignId}`);
    await expect(
      page.getByRole("main").getByText("The invoice is void"),
    ).toBeVisible();
    await page.screenshot({
      path: "test-results/replacement-invoice-before.png",
      fullPage: true,
    });

    await confirm(page, {
      trigger: page.getByRole("button", {
        name: "Issue replacement invoice",
      }),
      title: "Issue replacement invoice?",
      confirm: "Issue replacement invoice",
    });
    await expectToast(page, "Replacement invoice sent");

    const invoices = await prisma.invoice.findMany({
      where: { campaignId: scenario.campaign.campaignId },
      orderBy: { createdAt: "asc" },
    });
    expect(invoices.map((invoice) => invoice.stripeInvoiceStatus)).toEqual([
      "void",
      "open",
    ]);
    expect(invoices[1].stripeInvoiceId).not.toBe(scenario.stripeInvoiceId);
    expect(invoices[1].stripeInvoiceAmountDue).toBe(50_000);

    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
    });
    expect(payout.stripeTransferId).toBe("tr_early_release");

    await expect(
      page.getByRole("button", { name: "Issue replacement invoice" }),
    ).toHaveCount(0);
    await page.screenshot({
      path: "test-results/replacement-invoice-after.png",
      fullPage: true,
    });
  });
});

const nlBillingAddress = {
  line1: "Keizersgracht 1",
  line2: null,
  city: "Amsterdam",
  state: null,
  postalCode: "1015 CJ",
  country: "NL",
};

/** Activates a campaign through the UI, optionally with a platform fee, and returns its invoice. */
async function activateBrandVatCampaign(
  page: Page,
  stripe: FakeStripeClient,
  options: {
    amounts?: number[];
    billingAddress?: SeedBrandOptions["billingAddress"];
    taxId?: string;
    platformFeeAmount?: number;
  } = {},
) {
  const seeded = await seedBillableCampaign(stripe, {
    amounts: options.amounts ?? [50_000],
    brand: {
      billingAddress: options.billingAddress ?? null,
      taxId: options.taxId ?? null,
    },
  });

  if (options.platformFeeAmount) {
    await prisma.campaign.update({
      where: { id: seeded.campaign.campaignId },
      data: { platformFeeAmount: options.platformFeeAmount },
    });
  }

  await page.goto(`/admin/campaigns/${seeded.campaign.campaignId}`);
  await confirm(page, {
    trigger: page.getByRole("button", { name: "Activate campaign" }),
    confirm: "Activate",
    exact: true,
  });
  await expectToast(page, "Campaign activated");

  const invoice = await prisma.invoice.findFirstOrThrow({
    where: { campaignId: seeded.campaign.campaignId },
  });
  return { ...seeded, invoice };
}

test.describe("brand VAT", () => {
  test("Dutch brand: activation taxes the line items and the platform fee, and it's shown on the invoice and campaign pages", async ({
    page,
    stripe,
  }) => {
    const { campaign, invoice } = await activateBrandVatCampaign(page, stripe, {
      amounts: [50_000],
      billingAddress: nlBillingAddress,
      platformFeeAmount: 5_000,
    });

    expect(invoice.stripeInvoiceTax).toBe(11_550);
    expect(invoice.stripeInvoiceAmountDue).toBe(66_550);

    await page.goto(`/admin/invoices/${invoice.id}`);
    await expect(
      page.getByRole("main").getByText("Awaiting payment (incl. 21% VAT)"),
    ).toBeVisible();
    await expect(
      page
        .getByRole("main")
        .getByText(/665[.,]50/)
        .first(),
    ).toBeVisible();

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(
      page
        .getByRole("main")
        .getByText(/incl\. 21% VAT/)
        .first(),
    ).toBeVisible();
  });

  test("non-Dutch EU brand (DE) with a VAT ID: activation reverse charges the invoice", async ({
    page,
    stripe,
  }) => {
    const { invoice } = await activateBrandVatCampaign(page, stripe, {
      billingAddress: { ...nlBillingAddress, country: "DE" },
      taxId: "DE123456789",
    });

    expect(invoice.stripeInvoiceTax).toBeFalsy();
    expect(invoice.stripeInvoiceAmountDue).toBe(50_000);
    const stripeInvoice = await stripe.getInvoice(invoice.stripeInvoiceId);
    expect(stripeInvoice?.footer).toMatch(/BTW verlegd.*DE123456789/);

    await page.goto(`/admin/invoices/${invoice.id}`);
    await expect(
      page.getByRole("main").getByText("Awaiting payment", { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("main").getByText(/VAT/)).not.toBeVisible();
  });

  test("Dutch brand: the creator payout is unaffected by the invoice's 21% VAT", async ({
    page,
    request,
    stripe,
  }) => {
    const { campaign, invoice } = await activateBrandVatCampaign(page, stripe, {
      billingAddress: nlBillingAddress,
    });
    expect(invoice.stripeInvoiceTax).toBe(10_500);

    await prisma.deliverable.updateMany({
      where: { lineItemId: { in: campaign.lineItemIds } },
      data: { status: "approved" },
    });

    await stripe.payInvoice(invoice.stripeInvoiceId);

    const paidAt = Math.floor(Date.now() / 1000);
    const response = await deliverPlatformWebhook(
      request,
      stripeEvent("invoice.paid", {
        id: invoice.stripeInvoiceId,
        object: "invoice",
        status: "paid",
        currency: "eur",
        amount_due: 60_500,
        amount_paid: 60_500,
        due_date: paidAt + 30 * 24 * 60 * 60,
        hosted_invoice_url: `https://fake.stripe.local/invoices/${invoice.stripeInvoiceId}`,
        invoice_pdf: `https://fake.stripe.local/invoices/${invoice.stripeInvoiceId}.pdf`,
        status_transitions: { paid_at: paidAt },
        lines: { data: [{ description: campaign.name }] },
      }),
    );
    expect(response.status()).toBe(200);

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await confirm(page, {
      trigger: page.getByRole("button", { name: /^Release/ }),
      title: "Release 1 payout?",
      confirm: "Release now",
    });
    await expectToast(page, "Released 1 payout");

    const payout = await prisma.payout.findFirstOrThrow({
      where: { campaignId: campaign.campaignId },
    });
    expect(payout.stripeTransferAmount).toBe(50_000);

    expect(
      await stripe.lastRequest(STRIPE_ROUTES.createTransfer),
    ).toMatchObject({
      input: { amount: "50000" },
    });
  });
});

test.describe("invoices list toolbar", () => {
  test("an open invoice with no synced amount shows a placeholder, not a zero", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const brandName = `Unsynced Brand ${suffix}`;
    const { invoice } = await seedListedInvoice({ brandName });
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { stripeInvoiceAmountDue: null },
    });

    await page.goto("/admin/invoices");
    await filterByName(page, suffix);
    const amount = page
      .getByRole("row", { name: new RegExp(brandName) })
      .getByRole("cell")
      .last();
    await expect(amount).toHaveText("–");
  });

  test("an invoice page with no synced amount shows a placeholder, not a zero", async ({
    page,
  }) => {
    const { invoice } = await seedListedInvoice();
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { stripeInvoiceAmountDue: null, stripeInvoiceTax: 10_500 },
    });

    await page.goto(`/admin/invoices/${invoice.id}`);
    await expect(page.getByRole("definition").first()).toHaveText(
      /^–Awaiting payment/,
    );
    await expect(
      page.getByRole("row", { name: /Total/ }).getByRole("cell").last(),
    ).toHaveText("–");
  });

  test("search filters rows to the matching campaign", async ({ page }) => {
    const suffix = uniqueSuffix();
    const matchCampaign = `Toolbar Match Campaign ${suffix}`;
    const otherCampaign = `Toolbar Other Campaign ${suffix}`;
    await seedListedInvoice({ campaignName: matchCampaign });
    await seedListedInvoice({ campaignName: otherCampaign });

    await page.goto("/admin/invoices");
    const table = page.getByRole("table");

    // Same status-sort fragility as the status filter test: scope to this
    // test's rows before asserting on the unfiltered table.
    await filterByName(page, suffix);
    await expect(table.getByText(matchCampaign)).toBeVisible();
    await expect(table.getByText(otherCampaign)).toBeVisible();

    await filterByName(page, matchCampaign);
    await expect(table.getByText(matchCampaign)).toBeVisible();
    await expect(table.getByText(otherCampaign)).not.toBeVisible();
    await expect(page).toHaveURL(/q=/);
  });

  test("filtering by status narrows the list and persists across a reload", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const draftBrand = `Toolbar Draft Brand ${suffix}`;
    const paidBrand = `Toolbar Paid Brand ${suffix}`;
    await seedListedInvoice({
      brandName: draftBrand,
      status: "draft",
      amountDueCents: 0,
    });
    await seedListedInvoice({ brandName: paidBrand, status: "paid" });

    await page.goto("/admin/invoices");
    const table = page.getByRole("table");

    // Scope to this test's rows: the table sorts by status priority first,
    // so accumulated seed data elsewhere in the suite can otherwise push
    // the paid row onto a later page before status filtering narrows it.
    await filterByName(page, suffix);
    await expect(table.getByText(draftBrand)).toBeVisible();
    await expect(table.getByText(paidBrand)).toBeVisible();

    await page
      .getByRole("toolbar")
      .first()
      .getByRole("button", { name: "Status" })
      .click();
    await page.getByRole("option", { name: "Draft" }).click();

    await expect(table.getByText(draftBrand)).toBeVisible();
    await expect(table.getByText(paidBrand)).not.toBeVisible();

    // The status filter is persisted to local storage, not the URL: the
    // query string is untouched by it, and reloading the same URL (still
    // scoped by the earlier search) comes back filtered from storage alone.
    await expect(page).not.toHaveURL(/status=/);
    await page.goto(page.url());
    await expect(table.getByText(draftBrand)).toBeVisible();
    await expect(table.getByText(paidBrand)).not.toBeVisible();
  });

  test("the home queue's outstanding link filters to draft/open regardless of a stored filter", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const draftBrand = `Queue Draft Brand ${suffix}`;
    const paidBrand = `Queue Paid Brand ${suffix}`;
    await seedListedInvoice({
      brandName: draftBrand,
      status: "draft",
      amountDueCents: 0,
    });
    await seedListedInvoice({ brandName: paidBrand, status: "paid" });

    // Simulates a prior visit that left the invoices table filtered to paid
    // invoices; the deep link below must still win for this visit.
    await page.addInitScript(
      ([key, value]) => window.localStorage.setItem(key, value),
      [
        "admin-table:invoices",
        JSON.stringify({ columnFilters: [{ id: "status", value: ["paid"] }] }),
      ] as [string, string],
    );

    await page.goto("/admin");
    await page.getByRole("link", { name: /outstanding/ }).click();
    await expect(page).toHaveURL(/\/admin\/invoices\?status=draft,open/);

    const table = page.getByRole("table");
    await filterByName(page, suffix);
    await expect(table.getByText(draftBrand)).toBeVisible();
    await expect(table.getByText(paidBrand)).not.toBeVisible();
  });
});
