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
  uniqueSuffix,
} from "../helpers/seed";
import {
  clearEditor,
  confirm,
  expectToast,
  filterByName,
  openRowMenu,
  selectComboboxOption,
  statusBadge,
  tabPanel,
  toast,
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
  await page.getByLabel("Platform fee percentage").fill("");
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
    await expect(statusBadge(page)).toHaveText("Active");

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

  test("the money rail labels planned amounts, not money that moved", async ({
    page,
  }) => {
    const brand = await seedBrand();
    const creator = await seedCreator();
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId, amountCents: 60_000 },
    ]);
    await prisma.campaign.update({
      where: { id: campaign.campaignId },
      data: { status: "active" },
    });

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(
      page.getByText("Payouts planned", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Invoice total", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/^Money (in|out)$/)).toHaveCount(0);
  });

  test("the list Next up matches the page when the invoice is missing and approvals are pending", async ({
    page,
  }) => {
    const brand = await seedBrand();
    const creator = await seedCreator();
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);
    await prisma.campaign.update({
      where: { id: campaign.campaignId },
      data: { status: "active" },
    });

    await page.goto("/admin/campaigns");
    const row = await filterByName(page, campaign.name);
    await expect(row).toContainText("Fix invoice");
    await expect(row).not.toContainText("Approve");

    await row.click();
    await expect(
      page.getByText("The Stripe invoice was never created"),
    ).toBeVisible();
  });

  test("keeps offering Retry invoice creation after a failed retry leaves a draft, and finishes that draft on the second press", async ({
    page,
    stripe,
  }) => {
    const customerId = await stripe.seedCustomer({ name: "DE Brand" });
    const brand = await seedBrand({
      stripeCustomerId: customerId,
      billingAddress: {
        line1: "Unter den Linden 1",
        line2: null,
        city: "Berlin",
        state: null,
        postalCode: "10117",
        country: "DE",
      },
    });
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId, amountCents: 25_000 },
    ]);
    await prisma.campaign.update({
      where: { id: campaign.campaignId },
      data: { status: "active", activatedAt: new Date() },
    });

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(
      page.getByText("The Stripe invoice was never created"),
    ).toBeVisible();

    await confirm(page, {
      trigger: page.getByRole("button", { name: "Retry invoice creation" }),
      title: "Retry invoice creation?",
      confirm: "Retry invoice creation",
    });
    await expectToast(page, /EU VAT ID/);

    const draftsAfterFirst = await prisma.invoice.findMany({
      where: { campaignId: campaign.campaignId },
    });
    expect(draftsAfterFirst).toHaveLength(1);
    expect(draftsAfterFirst[0].stripeInvoiceStatus).toBe("draft");

    await prisma.brand.update({
      where: { id: brand.brandId },
      data: { taxId: "DE123456789", taxIdType: "eu_vat" },
    });

    await page.reload();
    await expect(
      page.getByText("The Stripe invoice is still a draft"),
    ).toBeVisible();
    await expect(page.getByText("finish and send that draft")).toBeVisible();

    await confirm(page, {
      trigger: page.getByRole("button", { name: "Retry invoice creation" }),
      title: "Retry invoice creation?",
      confirm: "Retry invoice creation",
    });
    await expectToast(page, "Draft invoice finalized and sent on Stripe");
    await expect(
      page.getByRole("button", { name: "Retry invoice creation" }),
    ).toHaveCount(0);

    const invoicesAfterSecond = await prisma.invoice.findMany({
      where: { campaignId: campaign.campaignId },
    });
    expect(invoicesAfterSecond).toHaveLength(1);
    expect(invoicesAfterSecond[0]).toMatchObject({
      stripeInvoiceId: draftsAfterFirst[0].stripeInvoiceId,
      stripeInvoiceStatus: "open",
    });
    expect(await stripe.requestCount(STRIPE_ROUTES.createInvoice)).toBe(1);
  });

  test("the list shows creators as avatars, with a card of names and handles on hover and on focus", async ({
    page,
  }) => {
    const brand = await seedBrand();
    const creators = await Promise.all(
      ["Ada Stone", "Ben Okoro", "Cleo Marin", "Dev Anand"].map((name, index) =>
        seedCreator({
          name: `${name} ${uniqueSuffix()}`,
          channels: [{ platform: "youtube", handle: `@channel-${index}` }],
        }),
      ),
    );
    const campaign = await seedCampaign(
      brand.brandId,
      creators.map(({ creatorId }) => ({ creatorId })),
    );

    await page.goto("/admin/campaigns");
    const row = await filterByName(page, campaign.name);
    const group = row.getByRole("img", {
      name: creators.map(({ name }) => name).join(", "),
    });
    await expect(group).toContainText("+1");
    await expect(row.getByRole("link")).toHaveCount(0);

    const avatars = group.locator('[data-slot="avatar"]');
    const first = await avatars.nth(0).boundingBox();
    const second = await avatars.nth(1).boundingBox();
    expect((first?.x ?? 0) + (first?.width ?? 0) - (second?.x ?? 0)).toBe(4);

    const initials = group.locator('[data-slot="avatar-fallback"]');
    await expect(initials).toHaveText(["AS", "BO", "CM"]);
    for (const index of [0, 1, 2]) {
      const initialRight = await initials.nth(index).evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getBoundingClientRect().right;
      });
      const next = await group
        .locator(":scope > *")
        .nth(index + 1)
        .boundingBox();
      expect(initialRight).toBeLessThanOrEqual(next?.x ?? 0);
    }

    const card = page.locator('[data-slot="hover-card-content"]');
    await group.hover();
    for (const creator of creators) {
      await expect(card).toContainText(creator.name);
    }
    await expect(card).toContainText("YouTube channel-3");
    await expect(card).not.toContainText("@");
    await expect(card.getByRole("link")).toHaveCount(0);

    await page.getByPlaceholder("Search campaigns...").hover();
    await expect(card).toBeHidden();
    await group.focus();
    await expect(card).toContainText(creators[3].name);

    await card.getByText(creators[0].name).click();
    await expect(card).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/campaigns(\?|$)/);

    await group.click();
    await expect(page).toHaveURL(
      new RegExp(`/admin/campaigns/${campaign.campaignId}`),
    );
  });

  test("the creators card scrolls inside the viewport for a long list and scrolls by arrow keys, and Enter on the group or the row opens the campaign", async ({
    page,
  }) => {
    const brand = await seedBrand();
    const creators = await Promise.all(
      Array.from({ length: 16 }, () => seedCreator()),
    );
    const campaign = await seedCampaign(
      brand.brandId,
      creators.map(({ creatorId }) => ({ creatorId })),
    );

    await page.goto("/admin/campaigns");
    const row = await filterByName(page, campaign.name);
    const card = page.locator('[data-slot="hover-card-content"]');
    await row.getByRole("img").hover();
    await expect(card).toContainText(creators[0].name);

    const viewport = page.viewportSize();
    const box = await card.boundingBox();
    expect(box?.y).toBeGreaterThanOrEqual(0);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(
      viewport?.height ?? 0,
    );
    expect(
      await card.evaluate((node) => node.scrollHeight > node.clientHeight),
    ).toBe(true);
    await page.getByPlaceholder("Search campaigns...").hover();
    await expect(card).toBeHidden();
    const group = row.getByRole("img");
    await group.focus();
    await expect(card).toContainText(creators[0].name);
    for (let step = 0; step < 20; step++)
      await page.keyboard.press("ArrowDown");
    await expect(card.getByText(creators[15].name)).toBeInViewport();
    await expect(page).toHaveURL(/\/admin\/campaigns(\?|$)/);

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(
      new RegExp(`/admin/campaigns/${campaign.campaignId}`),
    );

    await page.goto("/admin/campaigns");
    const sameRow = await filterByName(page, campaign.name);
    await sameRow.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(
      new RegExp(`/admin/campaigns/${campaign.campaignId}`),
    );
  });

  test("each line item has its own remove button, and removing a filled line asks first", async ({
    page,
    stripe,
  }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(stripe);

    await page.goto("/admin/campaigns/new");
    await selectComboboxOption(
      page,
      "Select a brand…",
      brand.name,
      new RegExp(brand.name),
    );
    const addLine = page.getByRole("button", { name: "Add line" });
    await addLine.click();
    await addLine.click();
    await addLine.click();
    const descriptions = page.getByPlaceholder("e.g. YouTube integration");
    await descriptions.nth(0).fill("First reel");
    await page.getByPlaceholder("0.00").nth(0).fill("100");
    await descriptions.nth(1).fill("Second reel");

    await page.getByPlaceholder("Select creator").first().click();
    await page.getByPlaceholder("Select creator").first().fill(creator.name);
    await expect(page.getByText("Remove row")).toHaveCount(0);
    await page.getByRole("option", { name: new RegExp(creator.name) }).click();

    await page.getByRole("button", { name: "Remove line 3" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(descriptions).toHaveCount(2);
    await expect(addLine).toBeFocused();

    await page.getByRole("button", { name: "Remove line 1" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Remove line 1?" });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(
      page.getByRole("button", { name: "Remove line 1" }),
    ).toBeFocused();
    await expect(descriptions).toHaveCount(2);
    await expect(descriptions.nth(0)).toHaveValue("First reel");

    await page.getByRole("button", { name: "Remove line 1" }).click();
    await dialog.getByRole("button", { name: "Remove" }).click();
    await expect(descriptions).toHaveCount(1);
    await expect(descriptions.first()).toHaveValue("Second reel");
    await expect(addLine).toBeFocused();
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
    await expect(statusBadge(page)).toHaveText("Cancelled");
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
    await expect(statusBadge(page)).toHaveText("Draft");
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

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await page.getByRole("button", { name: "Previous invoices (1)" }).click();
    await expect(
      page.getByRole("link", {
        name: new RegExp(firstInvoice.stripeInvoiceNumber ?? ""),
      }),
    ).toHaveAttribute("href", `/admin/invoices/${firstInvoice.id}`);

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
    await expect(statusBadge(page)).toHaveText("Active");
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
    await expect(page).toHaveURL(/\/admin\/campaigns$/);

    expect(await stripe.getInvoice(invoice.stripeInvoiceId)).toBeNull();
    expect(await stripe.lastRequest(STRIPE_ROUTES.deleteInvoice)).toMatchObject(
      { path: `/v1/invoices/${invoice.stripeInvoiceId}` },
    );
    expect(await prisma.invoice.count({ where: { campaignId } })).toBe(0);
    expect(
      await prisma.campaign.findUnique({ where: { id: campaignId } }),
    ).toBeNull();
  });
});

test.describe("campaign detail tabs", () => {
  test("approves a deliverable inline, keeps the row in place and undoes it from the toast", async ({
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
    const approve = { name: "Approve", exact: true } as const;
    await expect(firstRow.getByRole("button", approve)).toBeVisible();
    await expect(secondRow.getByRole("button", approve)).toBeVisible();

    await expect(firstRow.getByRole("link", { name: first.name })).toHaveCount(
      0,
    );

    const topRow = panel.getByRole("row").nth(1);
    // biome-ignore lint/performance/useDomNodeTextContent: the assertion reads the text a person sees (#886)
    const topName = (await topRow.innerText()).includes(first.name)
      ? first.name
      : second.name;
    const topApproved = topRow.getByText("Approved", { exact: true });

    await topRow.getByRole("button", approve).click();
    await expectToast(page, `Approved ${topName}'s deliverable`);
    await expect(
      page.getByRole("main").getByText(`Approved ${topName}'s deliverable`),
    ).toBeVisible();
    await expect(topApproved).toBeVisible();
    await expect(topRow).toContainText(topName);

    await toast(page, `Approved ${topName}'s deliverable`)
      .getByRole("button", { name: "Undo" })
      .click();
    await expectToast(page, `Reverted ${topName}'s deliverable to pending`);
    await expect(topRow.getByRole("button", approve)).toBeVisible();
    expect(
      await prisma.deliverable.count({
        where: {
          status: "approved",
          lineItem: { campaignId: campaign.campaignId },
        },
      }),
    ).toBe(0);

    const approvedNotice = toast(page, `Approved ${topName}'s deliverable`);
    await expect(approvedNotice).toHaveCount(0);
    await topRow.getByRole("button", approve).click();
    await expect(approvedNotice).toBeVisible();
    await expect(topApproved).toBeVisible();

    const status = panel.getByRole("button", { name: "Status" });
    for (const direction of ["Desc", "Asc"]) {
      const item = page.getByRole("menuitemcheckbox", { name: direction });
      await expect(async () => {
        if (!(await item.isVisible())) await status.click();
        await item.click({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });
    }
    const otherName = topName === first.name ? second.name : first.name;
    await expect(topRow).toContainText(otherName);
    await expect(topRow.getByRole("button", approve)).toBeVisible();

    await page.reload();
    await expect(
      panel
        .getByRole("row")
        .filter({ hasText: topName })
        .getByText("Approved", { exact: true }),
    ).toBeVisible();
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

  test("undoes an archive from the toast after the row left the list", async ({
    page,
  }) => {
    const campaign = await seedCompletedCampaign(`Undo Me ${uniqueSuffix()}`);

    await page.goto("/admin/campaigns");
    const row = await filterByName(page, campaign.name);
    await openRowMenu(row);
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await expectToast(page, "Campaign archived");
    await expect(row).not.toBeVisible();

    await toast(page, "Campaign archived")
      .getByRole("button", { name: "Undo" })
      .click();
    await expectToast(page, "Campaign unarchived");
    await expect(row).toBeVisible();
    expect(await archivedAt(campaign.campaignId)).toBeNull();
  });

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

    await selectArchived();
    await expect(archivedRow).toContainText("Archived");
    await expect(archivedRow).not.toContainText("Completed");

    await page.reload();
    await expect(archivedRow).toBeVisible();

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
});

test.describe("campaigns list on a touch tablet", () => {
  test.use({
    viewport: { width: 1024, height: 768 },
    hasTouch: true,
    isMobile: true,
  });

  test("a tap on the creators cell opens the campaign", async ({ page }) => {
    const brand = await seedBrand();
    const creator = await seedCreator();
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);

    await page.goto("/admin/campaigns");
    const row = await filterByName(page, campaign.name);
    const group = row.getByRole("img", { name: creator.name });
    await expect(group).toBeVisible();

    await group.tap();
    await expect(page).toHaveURL(
      new RegExp(`/admin/campaigns/${campaign.campaignId}`),
    );
  });
});
