import type { Page } from "@playwright/test";
import { STRIPE_ROUTES } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import {
  type SeededBrand,
  type SeededCreator,
  seedBillableCampaign,
  seedBrand,
  seedCampaign,
  seedCreator,
  seedCreatorWithVerifiedConnect,
  seedPayoutScenario,
  uniqueSuffix,
} from "../helpers/seed";
import {
  clearEditor,
  confirm,
  expectToast,
  filterByName,
  openRowMenu,
  searchInput,
  selectComboboxOption,
  statusBadge,
  tabPanel,
} from "../helpers/ui";
import { deliverPlatformWebhook, stripeEvent } from "../helpers/webhooks";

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

/**
 * Saves a draft campaign through the create form with one line item, which
 * is the only way (seedCampaign never calls Stripe) to land a real Stripe
 * draft invoice for a test to build on.
 */
async function createDraftWithStripeInvoiceThroughUi(
  page: Page,
  options: {
    brand: SeededBrand;
    creator: SeededCreator;
    amountCents?: number;
    name?: string;
  },
): Promise<{ campaignId: string; name: string }> {
  const { brand, creator } = options;
  const amountCents = options.amountCents ?? 50_000;
  const name = options.name ?? `E2E Draft Invoice ${uniqueSuffix()}`;

  await page.goto("/admin/campaigns/new");
  await page.getByLabel("Campaign name").fill(name);
  await selectComboboxOption(
    page,
    "Select a brand…",
    brand.name,
    new RegExp(brand.name),
  );
  await page.getByRole("button", { name: "Use a fixed amount" }).click();
  await page.getByRole("button", { name: "Add line" }).click();
  await selectComboboxOption(
    page,
    "Select creator",
    creator.name,
    new RegExp(creator.name),
  );

  const row = page
    .locator("tbody tr")
    .filter({ has: page.getByPlaceholder("Select creator") })
    .first();
  await row.getByPlaceholder("e.g. YouTube integration").fill("Launch reel");
  const amountInput = row.getByPlaceholder("0.00");
  await amountInput.fill(String(amountCents / 100));
  await expect(amountInput).toHaveValue(String(amountCents / 100));

  const saveDraft = page.getByRole("button", { name: "Save draft" });
  await expect(saveDraft).toBeEnabled();
  await saveDraft.click();
  await expect(page).toHaveURL(/\/admin\/campaigns\/[0-9a-f]{24}$/, {
    timeout: 30_000,
  });

  const campaignId = new URL(page.url()).pathname.split("/").pop();
  if (!campaignId) throw new Error("Missing campaign id in URL");
  return { campaignId, name };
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

  test("a new draft charges a 25% platform fee that follows the line items", async ({
    page,
    stripe,
  }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    const name = `E2E Percent Fee ${uniqueSuffix()}`;

    await page.goto("/admin/campaigns/new");
    await page.getByLabel("Campaign name").fill(name);
    await selectComboboxOption(
      page,
      "Select a brand…",
      brand.name,
      new RegExp(brand.name),
    );

    await expect(
      page.getByRole("button", { name: "Use a fixed amount" }),
    ).toBeVisible();
    const percentInput = page.getByLabel("Platform fee percentage");
    await expect(percentInput).toHaveValue("25");

    await page.getByRole("button", { name: "Add line" }).click();
    await selectComboboxOption(
      page,
      "Select creator",
      creator.name,
      new RegExp(creator.name),
    );
    const row = page
      .locator("tbody tr")
      .filter({ has: page.getByPlaceholder("Select creator") })
      .first();
    await row.getByPlaceholder("e.g. YouTube integration").fill("Launch reel");
    const amountInput = row.getByPlaceholder("0.00");
    await amountInput.fill("400");
    await expect(amountInput).toHaveValue("400");

    const feeRow = page.locator("tfoot tr").filter({ hasText: "Platform fee" });
    await expect(feeRow).toContainText("100.00");

    await percentInput.fill("10");
    await expect(feeRow).toContainText("40.00");

    const saveDraft = page.getByRole("button", { name: "Save draft" });
    await expect(saveDraft).toBeEnabled();
    await saveDraft.click();
    await expect(page).toHaveURL(/\/admin\/campaigns\/[0-9a-f]{24}$/, {
      timeout: 30_000,
    });

    const campaignId = new URL(page.url()).pathname.split("/").pop();
    if (!campaignId) throw new Error("Missing campaign id in URL");
    const draft = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
    });
    expect(draft.platformFeePercent).toBe(10);
    expect(draft.platformFeeAmount).toBe(4_000);

    await expect(page.getByLabel("Platform fee percentage")).toHaveValue("10");

    await page.getByRole("button", { name: "Use a fixed amount" }).click();
    await expect(page.locator("tfoot").getByPlaceholder("0.00")).toHaveValue(
      "40",
    );
    await expect(page.getByLabel("Platform fee amount")).toBeFocused();

    await page.getByRole("button", { name: "Use a percentage" }).click();
    await expect(page.getByLabel("Platform fee percentage")).toHaveValue("10");
    await expect(page.getByLabel("Platform fee percentage")).toBeFocused();
  });

  test("saves a fee-only draft but refuses to activate it without a creator line item", async ({
    page,
    stripe,
  }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const name = `E2E Fee Only ${uniqueSuffix()}`;

    await page.goto("/admin/campaigns/new");
    await page.getByLabel("Campaign name").fill(name);
    await selectComboboxOption(
      page,
      "Select a brand…",
      brand.name,
      new RegExp(brand.name),
    );

    await expect(page.getByRole("button", { name: "Add line" })).toBeVisible();

    await page.getByRole("button", { name: "Use a fixed amount" }).click();
    const feeInput = page.getByPlaceholder("0.00");
    await feeInput.fill("100");
    await expect(feeInput).toHaveValue("100");

    const saveDraft = page.getByRole("button", { name: "Save draft" });
    await expect(saveDraft).toBeEnabled();
    await saveDraft.click();
    await expect(page).toHaveURL(/\/admin\/campaigns\/[0-9a-f]{24}$/, {
      timeout: 30_000,
    });

    const campaignId = new URL(page.url()).pathname.split("/").pop();
    if (!campaignId) throw new Error("Missing campaign id in URL");

    const draft = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
    });
    expect(draft.status).toBe("draft");
    expect(draft.platformFeeAmount).toBe(10_000);

    await expect(
      page.getByRole("button", { name: "Activate campaign" }),
    ).toHaveCount(0);
    await expect(
      page.getByText("Add at least one creator line item to activate."),
    ).toBeVisible();

    const invoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId },
    });
    expect(invoice.stripeInvoiceStatus).toBe("draft");
    expect(await stripe.requestCount(STRIPE_ROUTES.finalizeInvoice)).toBe(0);
    expect(await prisma.payout.count({ where: { campaignId } })).toBe(0);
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

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(
      page.getByRole("alert").filter({ hasText: "Stripe" }),
    ).toContainText("brand's billing settings");
    await expect(
      page.getByRole("button", { name: "Activate campaign" }),
    ).toHaveCount(0);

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
      title: "Cancel this campaign?",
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
      page
        .getByRole("main")
        .getByText(`Invoice ${firstInvoice.stripeInvoiceNumber} voided`)
        .first(),
    ).toBeVisible();

    const description = page.getByPlaceholder("e.g. YouTube integration");
    await description.fill("Second round reel");
    await expect(description).toHaveValue("Second round reel");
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

  test("shows the voided invoice under Previous invoices after a void", async ({
    page,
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

    // Reactivating creates a second, current invoice, which is the only way
    // a voided invoice becomes a genuinely *previous* one on a non-draft
    // campaign (a cancelled campaign's sole invoice stays "current").
    await activateThroughUi(page, campaign.campaignId);
    await expectToast(page, "Campaign activated");

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    const trigger = page.getByRole("button", {
      name: "Previous invoices (1)",
    });
    await expect(trigger).toBeVisible();

    const invoiceLink = page.getByRole("link", {
      name: new RegExp(firstInvoice.stripeInvoiceNumber ?? ""),
    });
    await expect(invoiceLink).toBeHidden();

    await trigger.click();
    await expect(invoiceLink).toBeVisible();
    await expect(invoiceLink).toHaveAttribute(
      "href",
      `/admin/invoices/${firstInvoice.id}`,
    );
  });

  test("moves a draft campaign to another brand, updating brand-derived values without a reload", async ({
    page,
    stripe,
  }) => {
    const nlBrand = await seedBrand({
      paymentTerms: 30,
      stripeCustomerId: await stripe.seedCustomer(),
      billingAddress: {
        line1: "Keizersgracht 1",
        line2: null,
        city: "Amsterdam",
        state: null,
        postalCode: "1015 CJ",
        country: "NL",
      },
    });
    const otherBrand = await seedBrand({
      paymentTerms: 45,
      stripeCustomerId: await stripe.seedCustomer(),
    });
    const creator = await seedCreator();
    const campaign = await seedCampaign(nlBrand.brandId, [
      { creatorId: creator.creatorId, amountCents: 50_000 },
    ]);

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);

    await expect(
      page.getByRole("main").getByRole("link", { name: nlBrand.name }),
    ).toBeVisible();
    await expect(page.getByText("VAT 21%")).toBeVisible();

    await page.getByRole("combobox", { name: "Brand" }).click();
    await page.getByRole("option", { name: otherBrand.name }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "Campaign updated successfully");

    await expect(
      page.getByRole("main").getByRole("link", { name: otherBrand.name }),
    ).toBeVisible();
    await expect(page.getByText("VAT 21%")).toHaveCount(0);

    await page.getByRole("button", { name: "Activate campaign" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText(otherBrand.name);
    await expect(dialog).toContainText("45-day terms");
    await dialog.getByRole("button", { name: "Cancel" }).click();

    const updated = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(updated.brandId).toBe(otherBrand.brandId);
    expect(updated.currency).toBe("EUR");

    const lineItems = await prisma.campaignLineItem.findMany({
      where: { campaignId: campaign.campaignId },
    });
    expect(lineItems.map((li) => li.amount)).toEqual([50_000]);

    await page.goto("/admin/campaigns");
    const row = await filterByName(page, campaign.name);
    await expect(row).toContainText(otherBrand.name);
  });

  test("a draft created with empty payment terms stores no override, and clearing an override removes it", async ({
    page,
    stripe,
  }) => {
    const brand = await seedBrand({
      paymentTerms: 21,
      stripeCustomerId: await stripe.seedCustomer(),
    });
    const name = `E2E No Override ${uniqueSuffix()}`;

    await page.goto("/admin/campaigns/new");
    const termsInput = page.getByLabel("Payment terms (days)");
    await expect(page.getByText(/^Brand default: /)).toHaveCount(0);
    await expect(page.getByText(/^Estimated due date: /)).toHaveCount(0);

    await page.getByLabel("Campaign name").fill(name);
    await selectComboboxOption(
      page,
      "Select a brand…",
      brand.name,
      new RegExp(brand.name),
    );

    await expect(termsInput).toHaveValue("");
    await expect(termsInput).toHaveAttribute("placeholder", "21");
    await expect(page.getByText("Brand default: 21 days")).toBeVisible();
    await expect(page.getByText(/^Estimated due date: /)).toBeVisible();

    const saveDraft = page.getByRole("button", { name: "Save draft" });
    await expect(saveDraft).toBeEnabled();
    await saveDraft.click();
    await expect(page).toHaveURL(/\/admin\/campaigns\/[0-9a-f]{24}$/, {
      timeout: 30_000,
    });

    const campaignId = new URL(page.url()).pathname.split("/").pop();
    if (!campaignId) throw new Error("Missing campaign id in URL");

    const created = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
    });
    expect(created.paymentTermsDays).toBeNull();

    await expect(termsInput).toHaveValue("");
    await termsInput.fill("21");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "Campaign updated successfully");
    const overridden = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
    });
    expect(overridden.paymentTermsDays).toBe(21);

    await termsInput.fill("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "Campaign updated successfully");
    const cleared = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
    });
    expect(cleared.paymentTermsDays).toBeNull();
  });

  test("a draft overrides the brand's payment terms, then locks them on activation", async ({
    page,
    stripe,
  }) => {
    const { campaign } = await seedBillableCampaign(stripe, {
      brand: { paymentTerms: 45 },
    });

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);

    const termsInput = page.getByLabel("Payment terms (days)");
    await expect(termsInput).toHaveValue("");
    await expect(termsInput).toHaveAttribute("placeholder", "45");
    await expect(page.getByText("Brand default: 45 days")).toBeVisible();
    const estimate = page.getByText(/^Estimated due date: /);
    await expect(estimate).toBeVisible();
    const brandEstimate = await estimate.textContent();

    await termsInput.fill("7");
    await expect(estimate).not.toHaveText(brandEstimate ?? "");

    await page.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "Campaign updated successfully");

    const saved = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(saved.paymentTermsDays).toBe(7);

    await page.getByRole("button", { name: "Activate campaign" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("7-day terms");
    await dialog.getByRole("button", { name: "Activate", exact: true }).click();
    await expectToast(page, "Campaign activated");

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(statusBadge(page)).toHaveText("active");
    await expect(page.getByLabel("Payment terms (days)")).toHaveCount(0);
    await expect(page.getByText("7 days")).toBeVisible();
    await expect(page.getByText("Due", { exact: true })).toBeVisible();
  });
});

test.describe("draft invoice", () => {
  // The sandbox always runs against a test-mode key (tests/setup/sandbox.ts
  // sets STRIPE_API_KEY to "sk_test_sandbox"), so the dashboard URL always
  // carries the test platform account id and a "/test" segment. Built here
  // instead of importing src/config/stripe.ts, which is "server-only" and
  // throws when required outside Next's RSC bundler.
  function stripeTestDashboardInvoiceUrl(stripeInvoiceId: string): string {
    return `https://dashboard.stripe.com/acct_1Sx5VFGzFOq7QAvF/test/invoices/${stripeInvoiceId}`;
  }

  test("1. creates a Stripe draft invoice when a draft campaign is saved", async ({
    page,
    stripe,
  }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(stripe);

    const { campaignId, name } = await createDraftWithStripeInvoiceThroughUi(
      page,
      { brand, creator, amountCents: 50_000 },
    );

    expect(await prisma.invoice.count({ where: { campaignId } })).toBe(1);
    const invoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId },
    });
    expect(invoice.stripeInvoiceStatus).toBe("draft");

    const stripeInvoice = (await stripe.getInvoice(
      invoice.stripeInvoiceId,
    )) as {
      status: string;
      lines: { data: { amount: number; description: string }[] };
    } | null;
    expect(stripeInvoice?.status).toBe("draft");
    expect(stripeInvoice?.lines.data).toHaveLength(1);
    expect(stripeInvoice?.lines.data[0]).toMatchObject({
      amount: 50_000,
      description: name,
    });

    const createInvoiceReq = await stripe.lastRequest(
      STRIPE_ROUTES.createInvoice,
    );
    expect(createInvoiceReq).toMatchObject({
      input: {
        customer: customerId,
        currency: "eur",
        collection_method: "send_invoice",
      },
    });
    expect(createInvoiceReq?.input.due_date).toBeUndefined();

    await page.getByRole("button", { name: "Campaign actions" }).click();
    const menuItem = page.getByRole("menuitem", { name: "View Stripe draft" });
    await expect(menuItem).toBeVisible();
    await expect(menuItem).toHaveAttribute(
      "href",
      stripeTestDashboardInvoiceUrl(invoice.stripeInvoiceId),
    );
  });

  test("2. editing a draft's line item amount updates the Stripe draft, a brief-only edit does not", async ({
    page,
    stripe,
  }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(stripe);

    const { campaignId } = await createDraftWithStripeInvoiceThroughUi(page, {
      brand,
      creator,
      amountCents: 40_000,
    });
    const invoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId },
    });

    await page.goto(`/admin/campaigns/${campaignId}`);
    const row = page
      .locator("tbody tr")
      .filter({ has: page.getByPlaceholder("Select creator") })
      .first();
    const amountInput = row.getByPlaceholder("0.00");
    await amountInput.fill("600");
    await expect(amountInput).toHaveValue("600");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "Campaign updated successfully");

    expect(
      await stripe.lastRequest(STRIPE_ROUTES.updateInvoiceItem),
    ).toMatchObject({ input: { amount: "60000" } });

    const stripeInvoice = (await stripe.getInvoice(
      invoice.stripeInvoiceId,
    )) as {
      lines: { data: { amount: number }[] };
    } | null;
    expect(stripeInvoice?.lines.data).toHaveLength(1);
    expect(stripeInvoice?.lines.data[0].amount).toBe(60_000);

    await page.reload();
    await stripe.clearTraffic();

    const briefEditor = page
      .locator("section")
      .filter({
        has: page.getByRole("heading", { name: "Details", exact: true }),
      })
      .locator("[data-slate-editor]");
    await clearEditor(page, briefEditor);
    await page.keyboard.type("Now with a brief.");
    await expect(
      page.getByRole("button", { name: "Save changes" }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "Campaign updated successfully");

    expect(await stripe.requestCount(STRIPE_ROUTES.getInvoice)).toBe(0);
    expect(await stripe.requestCount(STRIPE_ROUTES.updateInvoiceItem)).toBe(0);
  });

  test("3. a Stripe failure while saving an edit fails the save without touching the campaign", async ({
    page,
    stripe,
  }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(stripe);

    const { campaignId, name } = await createDraftWithStripeInvoiceThroughUi(
      page,
      { brand, creator, amountCents: 40_000 },
    );

    await page.goto(`/admin/campaigns/${campaignId}`);
    const newName = `${name} edited`;
    await stripe.failNext(STRIPE_ROUTES.getInvoice);
    const nameInput = page.getByLabel("Campaign name");
    await nameInput.fill(newName);
    await expect(nameInput).toHaveValue(newName);
    await page.getByRole("button", { name: "Save changes" }).click();

    const errorAlert = page.getByRole("alert").filter({ hasText: "Stripe" });
    await expect(errorAlert).toBeVisible();

    const unchanged = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
    });
    expect(unchanged.name).toBe(name);
  });

  test("4. switching a draft's brand deletes the old Stripe draft, creates a new one, and re-snapshots currency", async ({
    page,
    stripe,
  }) => {
    const oldCustomerId = await stripe.seedCustomer();
    const newCustomerId = await stripe.seedCustomer();
    const oldBrand = await seedBrand({
      stripeCustomerId: oldCustomerId,
      currency: "EUR",
    });
    const newBrand = await seedBrand({
      stripeCustomerId: newCustomerId,
      currency: "USD",
    });
    const creator = await seedCreatorWithVerifiedConnect(stripe);

    const { campaignId } = await createDraftWithStripeInvoiceThroughUi(page, {
      brand: oldBrand,
      creator,
      amountCents: 50_000,
    });
    const oldInvoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId },
    });

    await page.goto(`/admin/campaigns/${campaignId}`);
    await page.getByRole("combobox", { name: "Brand" }).click();
    await page.getByRole("option", { name: newBrand.name }).click();
    await expect(page.getByText("billed in USD")).toBeVisible();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "Campaign updated successfully");

    expect(await stripe.getInvoice(oldInvoice.stripeInvoiceId)).toBeNull();
    expect(await stripe.lastRequest(STRIPE_ROUTES.deleteInvoice)).toMatchObject(
      { path: `/v1/invoices/${oldInvoice.stripeInvoiceId}` },
    );

    expect(await prisma.invoice.count({ where: { campaignId } })).toBe(1);
    const newInvoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId },
    });
    expect(newInvoice.id).not.toBe(oldInvoice.id);
    expect(newInvoice.stripeInvoiceId).not.toBe(oldInvoice.stripeInvoiceId);
    expect(newInvoice.stripeInvoiceStatus).toBe("draft");

    const newStripeInvoice = (await stripe.getInvoice(
      newInvoice.stripeInvoiceId,
    )) as { customer: string; currency: string } | null;
    expect(newStripeInvoice).toMatchObject({
      customer: newCustomerId,
      currency: "usd",
    });

    const updatedCampaign = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
    });
    expect(updatedCampaign.currency).toBe("USD");
  });

  test("5. activating a draft with an existing Stripe draft reuses it instead of creating a new invoice", async ({
    page,
    stripe,
  }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(stripe);

    const { campaignId } = await createDraftWithStripeInvoiceThroughUi(page, {
      brand,
      creator,
      amountCents: 50_000,
    });
    const draftInvoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId },
    });
    expect(await stripe.requestCount(STRIPE_ROUTES.createInvoice)).toBe(1);

    await activateThroughUi(page, campaignId);
    await expectToast(page, "Campaign activated");

    expect(await stripe.requestCount(STRIPE_ROUTES.createInvoice)).toBe(1);

    const activatedInvoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId },
    });
    expect(activatedInvoice.id).toBe(draftInvoice.id);
    expect(activatedInvoice.stripeInvoiceId).toBe(draftInvoice.stripeInvoiceId);
    expect(activatedInvoice.stripeInvoiceStatus).toBe("open");

    expect(
      await stripe.lastRequest(STRIPE_ROUTES.finalizeInvoice),
    ).toMatchObject({
      path: `/v1/invoices/${draftInvoice.stripeInvoiceId}/finalize`,
    });
    expect(await stripe.lastRequest(STRIPE_ROUTES.sendInvoice)).toMatchObject({
      path: `/v1/invoices/${draftInvoice.stripeInvoiceId}/send`,
    });
  });

  test("6. deleting a draft campaign deletes its Stripe draft invoice", async ({
    page,
    stripe,
  }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(stripe);

    const { campaignId } = await createDraftWithStripeInvoiceThroughUi(page, {
      brand,
      creator,
      amountCents: 30_000,
    });
    const invoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId },
    });

    await page.goto(`/admin/campaigns/${campaignId}`);
    await confirm(page, {
      trigger: page.getByRole("button", { name: "Delete draft" }),
      title: "Delete this draft?",
      confirm: "Delete draft",
    });
    await expectToast(page, "Draft campaign deleted");

    expect(await stripe.getInvoice(invoice.stripeInvoiceId)).toBeNull();
    expect(await stripe.lastRequest(STRIPE_ROUTES.deleteInvoice)).toMatchObject(
      { path: `/v1/invoices/${invoice.stripeInvoiceId}` },
    );
    expect(await prisma.invoice.count({ where: { campaignId } })).toBe(0);
    expect(
      await prisma.campaign.findUnique({ where: { id: campaignId } }),
    ).toBeNull();
  });

  test("7. create form blocks a brand without a Stripe customer", async ({
    page,
  }) => {
    const brand = await seedBrand();
    const name = `E2E Blocked Brand ${uniqueSuffix()}`;

    await page.goto("/admin/campaigns/new");
    await page.getByLabel("Campaign name").fill(name);
    await selectComboboxOption(
      page,
      "Select a brand…",
      brand.name,
      new RegExp(brand.name),
    );

    await expect(
      page.getByRole("alert").filter({ hasText: "Stripe" }),
    ).toContainText("brand's billing settings");
    await expect(
      page.getByRole("button", { name: "Save draft" }),
    ).toBeDisabled();
  });
});

test.describe("campaign detail tabs", () => {
  test("approves a deliverable inline and updates the status in place", async ({
    page,
    stripe,
  }) => {
    const brand = await seedBrand();
    const first = await seedCreatorWithVerifiedConnect(stripe);
    const second = await seedCreatorWithVerifiedConnect(stripe);
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: first.creatorId },
      { creatorId: second.creatorId },
    ]);
    await prisma.campaign.update({
      where: { id: campaign.campaignId },
      data: { status: "active", activatedAt: new Date() },
    });

    await page.goto(`/admin/campaigns/${campaign.campaignId}?tab=deliverables`);
    const panel = tabPanel(page, "deliverables");
    const firstRow = panel.getByRole("row").filter({ hasText: first.name });
    const secondRow = panel.getByRole("row").filter({ hasText: second.name });
    await expect(firstRow.getByText("Awaiting sign-off")).toBeVisible();
    await expect(secondRow.getByText("Awaiting sign-off")).toBeVisible();

    await expect(firstRow.getByRole("link", { name: first.name })).toHaveCount(
      0,
    );

    await firstRow
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await expectToast(page, `Approved ${first.name}'s deliverable`);

    await expect(firstRow.getByText("Approved", { exact: true })).toBeVisible();
    await expect(secondRow.getByText("Awaiting sign-off")).toBeVisible();

    await page.reload();
    await expect(firstRow.getByText("Approved", { exact: true })).toBeVisible();
  });

  test("keeps the open tab in the URL, across a reload", async ({
    page,
    stripe,
  }) => {
    const { campaign, creator } = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
    });

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(
      page
        .getByRole("main")
        .getByLabel("Campaign lifecycle")
        .getByText("Payouts released"),
    ).toBeVisible();
    const deliverables = tabPanel(page, "deliverables");
    await expect(
      deliverables.getByText("Brief", { exact: true }),
    ).toBeVisible();
    await expect(
      deliverables.getByText("Approved", { exact: true }),
    ).toBeVisible();

    await page.getByRole("tab", { name: "Payouts 1" }).click();
    await expect(page).toHaveURL(/tab=payouts/);
    await expect(tabPanel(page, "deliverables")).toBeHidden();
    await expect(
      tabPanel(page, "payouts").getByText("Ready to release"),
    ).toBeVisible();

    await page.reload();
    await expect(
      tabPanel(page, "payouts").getByText(creator.name).first(),
    ).toBeVisible();

    await expect(
      page.getByRole("heading", { name: "Internal notes", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("tab", { name: "Notes" })).toHaveCount(0);
  });

  test("releases a payout from the payouts tab", async ({ page, stripe }) => {
    const { campaign, payoutId } = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
    });

    await page.goto(`/admin/campaigns/${campaign.campaignId}?tab=payouts`);
    const payouts = tabPanel(page, "payouts");
    await expect(payouts.getByRole("checkbox")).toHaveCount(0);
    await payouts.getByRole("button", { name: "Row actions" }).click();
    await page.getByRole("menuitem", { name: "Release payout" }).click();
    await page.getByRole("button", { name: "Release now" }).click();
    await expectToast(page, /Released payout to/);

    const released = await prisma.payout.findUniqueOrThrow({
      where: { id: payoutId },
    });
    expect(released.stripeTransferId).toMatch(/^tr/);

    await page.reload();
    await payouts.getByRole("button", { name: "Row actions" }).click();
    await expect(
      page.getByRole("menuitem", { name: "Release payout" }),
    ).toHaveCount(0);
  });

  test("opens the deliverable detail page when a deliverables row is clicked", async ({
    page,
    stripe,
  }) => {
    const { campaign, creator, lineItemId } = await seedPayoutScenario(stripe);
    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId },
      select: { id: true },
    });

    await page.goto(`/admin/campaigns/${campaign.campaignId}?tab=deliverables`);
    const row = tabPanel(page, "deliverables")
      .getByRole("row")
      .filter({ hasText: creator.name });
    await row.getByRole("cell").filter({ hasText: creator.name }).click();

    await expect(page).toHaveURL(
      `/admin/campaigns/${campaign.campaignId}/deliverables/${deliverable.id}`,
    );
  });
});

test.describe("campaign row menu", () => {
  test("duplicates a campaign from the table row menu", async ({
    page,
    stripe,
  }) => {
    const brand = await seedBrand({
      stripeCustomerId: await stripe.seedCustomer(),
    });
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
    await openRowMenu(await filterByName(page, campaign.name));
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

    const duplicatedInvoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId: newCampaignId },
    });
    expect(duplicatedInvoice.stripeInvoiceStatus).toBe("draft");
    expect(
      await prisma.invoice.count({ where: { campaignId: newCampaignId } }),
    ).toBe(1);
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

    await openRowMenu(await filterByName(page, activeCampaign.name));
    await expect(
      page.getByRole("menuitem", { name: "Duplicate" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Delete" }),
    ).not.toBeVisible();
    await page.keyboard.press("Escape");

    await openRowMenu(await filterByName(page, draftCampaign.name));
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

test.describe("draft footer", () => {
  test("an empty clean draft shows disabled Save changes and Discard, and no Activate button", async ({
    page,
  }) => {
    const brand = await seedBrand();
    const draft = await seedCampaign(brand.brandId, []);

    await page.goto(`/admin/campaigns/${draft.campaignId}`);

    await expect(
      page.getByRole("button", { name: "Save changes" }),
    ).toBeDisabled();
    await expect(page.getByRole("button", { name: "Discard" })).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Activate campaign" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Delete draft" }),
    ).toHaveCount(0);
  });

  test("a priced clean draft shows Activate campaign and Delete draft", async ({
    page,
    stripe,
  }) => {
    const brand = await seedBrand({
      stripeCustomerId: await stripe.seedCustomer(),
    });
    const creator = await seedCreator();
    const draft = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);

    await page.goto(`/admin/campaigns/${draft.campaignId}`);

    await expect(
      page.getByRole("button", { name: "Activate campaign" }),
    ).toBeEnabled();
    await expect(
      page.getByRole("button", { name: "Delete draft" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Save changes" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Discard" })).toHaveCount(0);
  });

  test("footer Delete draft confirms, deletes and lands on the campaigns list", async ({
    page,
    stripe,
  }) => {
    const brand = await seedBrand({
      stripeCustomerId: await stripe.seedCustomer(),
    });
    const creator = await seedCreator();
    const draft = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);

    await page.goto(`/admin/campaigns/${draft.campaignId}`);

    await confirm(page, {
      trigger: page.getByRole("button", { name: "Delete draft" }),
      title: "Delete this draft?",
      confirm: "Delete draft",
    });
    await expectToast(page, "Draft campaign deleted");

    await expect(page).toHaveURL(/\/admin\/campaigns$/);
    expect(
      await prisma.campaign.findUnique({ where: { id: draft.campaignId } }),
    ).toBeNull();
  });

  test("editing a field switches the footer to Save changes and Discard", async ({
    page,
    stripe,
  }) => {
    const brand = await seedBrand({
      stripeCustomerId: await stripe.seedCustomer(),
    });
    const creator = await seedCreator();
    const draft = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);

    await page.goto(`/admin/campaigns/${draft.campaignId}`);
    await expect(
      page.getByRole("button", { name: "Activate campaign" }),
    ).toBeVisible();

    const name = page.getByLabel("Campaign name");
    await name.fill(`${draft.name} edited`);
    await expect(name).toHaveValue(`${draft.name} edited`);

    await expect(
      page.getByRole("button", { name: "Save changes" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Discard" })).toBeEnabled();
    await expect(
      page.getByRole("button", { name: "Activate campaign" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Delete draft" }),
    ).toHaveCount(0);
  });
});

test.describe("campaigns table state persistence", () => {
  test("persists sort, filter and column visibility across navigation and reload, and Reset clears them", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const brand = await seedBrand();
    const creator = await seedCreator();
    const low = await seedCampaign(
      brand.brandId,
      [{ creatorId: creator.creatorId, amountCents: 10_000 }],
      { name: `Alpha Low ${suffix}` },
    );
    const high = await seedCampaign(
      brand.brandId,
      [{ creatorId: creator.creatorId, amountCents: 90_000 }],
      { name: `Beta High ${suffix}` },
    );

    await page.goto("/admin/campaigns");
    const table = page.getByRole("table");
    const nameFilter = searchInput(page);

    await filterByName(page, suffix);
    await expect(table.getByText(low.name)).toBeVisible();
    await expect(table.getByText(high.name)).toBeVisible();

    await table.getByRole("button", { name: "Total", exact: true }).click();
    await page.getByRole("menuitemcheckbox", { name: "Desc" }).click();

    const dataRows = table.getByRole("row").filter({ hasNotText: "Name" });
    await expect(dataRows.nth(0)).toContainText(high.name);
    await expect(dataRows.nth(1)).toContainText(low.name);

    await table.getByRole("button", { name: "Brand", exact: true }).click();
    await page.getByRole("menuitemcheckbox", { name: "Hide" }).click();
    await expect(
      page.getByRole("columnheader", { name: "Brand", exact: true }),
    ).not.toBeVisible();

    async function assertPersisted() {
      await expect(nameFilter).toHaveValue(suffix);
      await expect(table.getByText(low.name)).toBeVisible();
      await expect(table.getByText(high.name)).toBeVisible();
      const rows = table.getByRole("row").filter({ hasNotText: "Name" });
      await expect(rows.nth(0)).toContainText(high.name);
      await expect(rows.nth(1)).toContainText(low.name);
      await expect(
        page.getByRole("columnheader", { name: "Brand", exact: true }),
      ).not.toBeVisible();
    }

    await page.getByRole("row").filter({ hasText: high.name }).click();
    await expect(page).toHaveURL(`/admin/campaigns/${high.campaignId}`);
    await page.goBack();
    await expect(page).toHaveURL("/admin/campaigns");
    await assertPersisted();

    await page.reload();
    await assertPersisted();

    await page
      .getByRole("button", { name: "Reset filters", exact: true })
      .click();
    await expect(nameFilter).toHaveValue("");
    await expect(
      page.getByRole("columnheader", { name: "Brand", exact: true }),
    ).toBeVisible();

    await table.getByRole("button", { name: "Total", exact: true }).click();
    await expect(
      page.getByRole("menuitemcheckbox", { name: "Desc" }),
    ).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Escape");

    const storedState = await page.evaluate(() =>
      window.localStorage.getItem("admin-table:campaigns"),
    );
    expect(storedState).toBeNull();
  });
});

test.describe("campaign archive", () => {
  async function seedCompletedCampaign(name: string) {
    const brand = await seedBrand();
    const creator = await seedCreator();
    const campaign = await seedCampaign(
      brand.brandId,
      [{ creatorId: creator.creatorId }],
      { name },
    );
    await prisma.campaign.update({
      where: { id: campaign.campaignId },
      data: { status: "completed", completedAt: new Date() },
    });
    return campaign;
  }

  async function archivedAt(campaignId: string) {
    const campaign = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
      select: { archivedAt: true },
    });
    return campaign.archivedAt;
  }

  test("archives from the row menu, finds it through the Status filter across reloads and Reset, and unarchives it", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const completed = await seedCompletedCampaign(`Archive Me ${suffix}`);
    const brand = await seedBrand();
    const creator = await seedCreator();
    const draft = await seedCampaign(
      brand.brandId,
      [{ creatorId: creator.creatorId }],
      { name: `Archive Draft ${suffix}` },
    );

    await page.goto("/admin/campaigns");
    const table = page.getByRole("table");
    const statusFilter = page
      .getByRole("toolbar")
      .first()
      .getByRole("button", { name: "Status" });
    const resetButton = page.getByRole("button", {
      name: "Reset filters",
      exact: true,
    });
    const archivedRow = table
      .getByRole("row")
      .filter({ hasText: completed.name });

    async function selectArchived() {
      await statusFilter.click();
      await page.getByRole("option", { name: "Archived" }).click();
      await page.keyboard.press("Escape");
    }

    await openRowMenu(await filterByName(page, draft.name));
    await expect(page.getByRole("menuitem", { name: "Delete" })).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Archive" }),
    ).not.toBeVisible();
    await page.keyboard.press("Escape");

    await openRowMenu(await filterByName(page, completed.name));
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await expectToast(page, "Campaign archived");
    await expect(archivedRow).not.toBeVisible();
    expect(await archivedAt(completed.campaignId)).not.toBeNull();

    await page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "Campaign archived" })
      .getByRole("button", { name: "Undo" })
      .click();
    await expectToast(page, "Campaign unarchived");
    await expect(archivedRow).toBeVisible();
    expect(await archivedAt(completed.campaignId)).toBeNull();

    await openRowMenu(archivedRow);
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await expect(archivedRow).not.toBeVisible();
    await expect.poll(() => archivedAt(completed.campaignId)).not.toBeNull();

    await selectArchived();
    await expect(archivedRow).toContainText("completed");
    await expect(archivedRow).toContainText("Archived");

    await page.reload();
    await expect(archivedRow).toBeVisible();
    const storedState = await page.evaluate(() =>
      window.localStorage.getItem("admin-table:campaigns"),
    );
    expect(storedState).toContain("archived");

    await resetButton.click();
    await expect(resetButton).not.toBeVisible();
    await filterByName(page, draft.name);
    await expect(archivedRow).not.toBeVisible();

    await page.goto("/admin/campaigns?status=archived");
    await openRowMenu(await filterByName(page, completed.name));
    await page.getByRole("menuitem", { name: "Unarchive" }).click();
    await expectToast(page, "Campaign unarchived");
    await expect(archivedRow).not.toBeVisible();
    expect(await archivedAt(completed.campaignId)).toBeNull();

    await resetButton.click();
    await filterByName(page, completed.name);
  });

  test("archives and unarchives from the detail page header menu, but not a draft", async ({
    page,
  }) => {
    const completed = await seedCompletedCampaign(
      `Archive Detail ${uniqueSuffix()}`,
    );
    const brand = await seedBrand();
    const creator = await seedCreator();
    const draft = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);

    await page.goto(`/admin/campaigns/${draft.campaignId}`);
    await page.getByRole("button", { name: "Campaign actions" }).click();
    await expect(
      page.getByRole("menuitem", { name: "Delete draft" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Archive" }),
    ).not.toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto(`/admin/campaigns/${completed.campaignId}`);
    const archivedBadge = page.getByRole("main").getByTestId("detail-archived");
    await expect(archivedBadge).not.toBeVisible();
    await page.getByRole("button", { name: "Campaign actions" }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await expectToast(page, "Campaign archived");
    expect(await archivedAt(completed.campaignId)).not.toBeNull();
    await expect(archivedBadge).toHaveText("Archived");

    await page.getByRole("button", { name: "Campaign actions" }).click();
    await page.getByRole("menuitem", { name: "Unarchive" }).click();
    await expectToast(page, "Campaign unarchived");
    expect(await archivedAt(completed.campaignId)).toBeNull();
    await expect(archivedBadge).not.toBeVisible();
  });
});
