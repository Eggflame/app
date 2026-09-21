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
  seedPayoutScenario,
  uniqueSuffix,
} from "../helpers/seed";
import {
  confirm,
  expectToast,
  selectComboboxOption,
  settle,
  statusBadge,
  tabPanel,
} from "../helpers/ui";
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

  test("saves and activates a fee-only draft with no line items", async ({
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

    await expect(page.getByText("No creators yet")).toBeVisible();

    const feeInput = page.getByPlaceholder("0.00");
    await settle(async () => {
      await feeInput.fill("100");
      await expect(feeInput).toHaveValue("100");
    });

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

    await activateThroughUi(page, campaignId);
    await expectToast(page, "Campaign activated");

    await page.goto(`/admin/campaigns/${campaignId}`);
    await expect(statusBadge(page)).toHaveText("active");

    const activated = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
    });
    expect(activated.status).toBe("active");

    const invoice = await prisma.invoice.findFirstOrThrow({
      where: { campaignId },
    });
    expect(invoice.stripeInvoiceStatus).toBe("open");

    expect(
      await stripe.lastRequest(STRIPE_ROUTES.createInvoiceItem),
    ).toMatchObject({
      input: {
        customer: customerId,
        amount: "10000",
      },
    });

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
  }) => {
    const nlBrand = await seedBrand({
      paymentTerms: 30,
      billingAddress: {
        line1: "Keizersgracht 1",
        line2: null,
        city: "Amsterdam",
        state: null,
        postalCode: "1015 CJ",
        country: "NL",
      },
    });
    const otherBrand = await seedBrand({ paymentTerms: 45 });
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
    const row = page.getByRole("row").filter({ hasText: campaign.name });
    await expect(row).toContainText(otherBrand.name);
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
    await row.click();

    await expect(page).toHaveURL(
      `/admin/campaigns/${campaign.campaignId}/deliverables/${deliverable.id}`,
    );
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
  }) => {
    const brand = await seedBrand();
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
  }) => {
    const brand = await seedBrand();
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
  }) => {
    const brand = await seedBrand();
    const creator = await seedCreator();
    const draft = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);

    await page.goto(`/admin/campaigns/${draft.campaignId}`);
    await expect(
      page.getByRole("button", { name: "Activate campaign" }),
    ).toBeVisible();

    await settle(async () => {
      const name = page.getByLabel("Campaign name");
      await name.fill(`${draft.name} edited`);
      await expect(name).toHaveValue(`${draft.name} edited`);
    });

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

// Same hydration remount hazard as the invoices toolbar's search input: the
// table state hook applies its post-mount merge right around when this fills,
// so retry until the value sticks.
async function fillNameFilter(page: Page, value: string) {
  await expect(async () => {
    const input = page.getByPlaceholder("Search campaigns...").first();
    await input.fill(value);
    await expect(input).toHaveValue(value, { timeout: 1_000 });
  }).toPass();
}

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
    const nameFilter = page.getByPlaceholder("Search campaigns...").first();

    await fillNameFilter(page, suffix);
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
