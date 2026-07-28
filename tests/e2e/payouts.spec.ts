import { expect, type Locator, type Page, test } from "@playwright/test";
import { FakeStripeClient, STRIPE_ROUTES } from "../fakes";
import {
  applySessionCookies,
  type SessionCookie,
  signInAsAdmin,
} from "../helpers/auth";
import {
  prisma,
  type SeededCreator,
  seedBrand,
  seedCampaign,
  seedCreator,
  seedCreatorWithVerifiedConnect,
  uniqueSuffix,
} from "../helpers/seed";
import {
  connectAccountNotification,
  deliverConnectWebhook,
  deliverPlatformWebhook,
  stripeEvent,
} from "../helpers/webhooks";

const stripe = new FakeStripeClient();

function overviewPanel(page: Page): Locator {
  return page.locator('[id^="radix-_r_"][id$="-content-overview"]');
}

async function ensurePlatform(): Promise<void> {
  const platform = await prisma.platform.findFirst();
  if (platform) {
    if (!platform.contactEmail) {
      await prisma.platform.update({
        where: { id: platform.id },
        data: { contactEmail: "billing@eggflame.test" },
      });
    }
    return;
  }
  const suffix = uniqueSuffix();
  const organization = await prisma.organization.create({
    data: {
      name: `Eggflame Platform ${suffix}`,
      slug: `platform-${suffix}`,
      createdAt: new Date(),
    },
  });
  await prisma.platform.create({
    data: {
      organizationId: organization.id,
      legalName: "Eggflame Test GmbH",
      contactEmail: "billing@eggflame.test",
    },
  });
}

function paidInvoiceObject(stripeInvoiceId: string): Record<string, unknown> {
  const paidAt = Math.floor(Date.now() / 1000);
  return {
    id: stripeInvoiceId,
    object: "invoice",
    status: "paid",
    amount_due: 50_000,
    amount_paid: 50_000,
    currency: "eur",
    status_transitions: { paid_at: paidAt },
    due_date: null,
    hosted_invoice_url: `https://stripe.test/hosted/${stripeInvoiceId}`,
    invoice_pdf: `https://stripe.test/pdf/${stripeInvoiceId}`,
    lines: { data: [] },
  };
}

interface ScenarioOptions {
  invoiceStatus?: "open" | "paid";
  deliverableApproved?: boolean;
  creator?: SeededCreator & { stripeAccountId: string };
}

async function seedPayoutScenario(options: ScenarioOptions = {}) {
  const brand = await seedBrand();
  const creator =
    options.creator ?? (await seedCreatorWithVerifiedConnect(stripe));
  const campaign = await seedCampaign(brand.brandId, [
    { creatorId: creator.creatorId },
  ]);
  await prisma.campaign.update({
    where: { id: campaign.campaignId },
    data: { status: "active" },
  });

  const stripeInvoiceId = `in_seed_${uniqueSuffix()}`;
  const invoiceStatus = options.invoiceStatus ?? "open";
  await prisma.invoice.create({
    data: {
      stripeInvoiceId,
      brandId: brand.brandId,
      campaignId: campaign.campaignId,
      currency: campaign.currency,
      stripeInvoiceStatus: invoiceStatus,
      ...(invoiceStatus === "paid"
        ? {
            stripeInvoiceAmountDue: 50_000,
            stripeInvoiceAmountPaid: 50_000,
            stripeInvoiceCurrency: "eur",
            stripeInvoicePaidAt: new Date(),
          }
        : {}),
    },
  });

  const lineItemId = campaign.lineItemIds[0];
  if (options.deliverableApproved) {
    await prisma.deliverable.update({
      where: { lineItemId },
      data: { status: "approved" },
    });
  }

  const payout = await prisma.payout.create({
    data: {
      campaignId: campaign.campaignId,
      lineItemId,
      currency: campaign.currency,
    },
  });

  return {
    brand,
    creator,
    campaign,
    lineItemId,
    payoutId: payout.id,
    stripeInvoiceId,
  };
}

async function approveDeliverableViaCampaignPage(
  page: Page,
  campaignId: string,
  creatorName: string,
): Promise<void> {
  await page.goto(`/admin/campaigns/${campaignId}`);
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(
    dialog.getByText(`Sign off ${creatorName}'s deliverable?`),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Approve" }).click();
  await expect(
    page.getByText(`Approved ${creatorName}'s deliverable`).first(),
  ).toBeVisible({ timeout: 15_000 });
}

async function confirmReleaseFromDetailPage(
  page: Page,
  creatorName: string,
): Promise<void> {
  await page
    .getByRole("button", { name: `Release payout to ${creatorName}` })
    .click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByText("Release payout?")).toBeVisible();
  await dialog.getByRole("button", { name: /^Release/ }).click();
}

test.describe("payout release", () => {
  let cookies: SessionCookie[];

  test.beforeAll(async () => {
    await stripe.reset();
    cookies = await signInAsAdmin();
  });

  test.beforeEach(async ({ context }) => {
    await applySessionCookies(context, cookies);
  });

  test("gates release until approval and payment, approving first", async ({
    page,
    request,
  }) => {
    const scenario = await seedPayoutScenario();

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page.getByRole("main").getByText("Waiting on brand invoice payment."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /^Release/ })).toBeDisabled();

    await approveDeliverableViaCampaignPage(
      page,
      scenario.campaign.campaignId,
      scenario.creator.name,
    );
    await expect
      .poll(async () => {
        const deliverable = await prisma.deliverable.findUnique({
          where: { lineItemId: scenario.lineItemId },
        });
        return deliverable?.status;
      })
      .toBe("approved");

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page.getByRole("main").getByText("Waiting on brand invoice payment."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /^Release/ })).toBeDisabled();

    const response = await deliverPlatformWebhook(
      request,
      stripeEvent("invoice.paid", paidInvoiceObject(scenario.stripeInvoiceId)),
    );
    expect(response.ok()).toBeTruthy();

    const invoice = await prisma.invoice.findUnique({
      where: { stripeInvoiceId: scenario.stripeInvoiceId },
    });
    expect(invoice?.stripeInvoiceStatus).toBe("paid");
    expect(invoice?.stripeInvoicePaidAt).not.toBeNull();

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page.getByRole("main").getByText("Ready to release."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: `Release payout to ${scenario.creator.name}`,
      }),
    ).toBeEnabled();
  });

  test("gates release until approval and payment, paying first", async ({
    page,
    request,
  }) => {
    const scenario = await seedPayoutScenario();

    const response = await deliverPlatformWebhook(
      request,
      stripeEvent("invoice.paid", paidInvoiceObject(scenario.stripeInvoiceId)),
    );
    expect(response.ok()).toBeTruthy();

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page
        .getByRole("main")
        .getByText("Approve the deliverable before releasing this payout"),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /^Release/ })).toBeDisabled();

    await approveDeliverableViaCampaignPage(
      page,
      scenario.campaign.campaignId,
      scenario.creator.name,
    );

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page.getByRole("main").getByText("Ready to release."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: `Release payout to ${scenario.creator.name}`,
      }),
    ).toBeEnabled();
  });

  test("releases an eligible payout and records the transfer", async ({
    page,
  }) => {
    await ensurePlatform();
    const scenario = await seedPayoutScenario({
      invoiceStatus: "paid",
      deliverableApproved: true,
    });

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page.getByRole("main").getByText("Ready to release."),
    ).toBeVisible();
    await confirmReleaseFromDetailPage(page, scenario.creator.name);
    await expect(
      page.getByText(new RegExp(`Released .* to ${scenario.creator.name}`)),
    ).toBeVisible({ timeout: 30_000 });

    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
      include: { selfBilledInvoice: true },
    });
    const transferId = payout.stripeTransferId ?? "";
    expect(transferId).toMatch(/^tr/);
    expect(payout.stripeTransferAmount).toBe(50_000);
    expect(payout.selfBillingStatus).toBe("issued");
    expect(payout.selfBilledInvoice).not.toBeNull();

    const transferRequest = (
      await stripe.requests(STRIPE_ROUTES.createTransfer)
    ).find(
      (entry) => entry.input.destination === scenario.creator.stripeAccountId,
    );
    expect(transferRequest).toBeDefined();
    expect(transferRequest?.input.amount).toBe("50000");
    expect(transferRequest?.input.currency).toBe("eur");
    expect(transferRequest?.input.metadata).toMatchObject({
      payout_id: scenario.payoutId,
    });

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(page.getByRole("main").getByText("Transfer ID")).toBeVisible();
    await expect(
      page.getByRole("main").getByText(transferId).first(),
    ).toBeVisible();
  });

  test("refuses release when the creator account is unverified on Stripe", async ({
    page,
  }) => {
    const accountId = await stripe.seedConnectAccount();
    const creator = await seedCreator({
      stripeAccountId: accountId,
      stripeVerified: true,
    });
    const scenario = await seedPayoutScenario({
      invoiceStatus: "paid",
      deliverableApproved: true,
      creator: { ...creator, stripeAccountId: accountId },
    });

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page.getByRole("main").getByText("Ready to release."),
    ).toBeVisible();
    await confirmReleaseFromDetailPage(page, creator.name);
    await expect(page.getByText(/is not verified on Stripe/)).toBeVisible({
      timeout: 30_000,
    });

    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
    });
    expect(payout.stripeTransferId).toBeNull();

    const transferAttempts = (
      await stripe.requests(STRIPE_ROUTES.createTransfer)
    ).filter((entry) => entry.input.destination === accountId);
    expect(transferAttempts).toHaveLength(0);
  });

  test("surfaces a transfer failure and leaves the payout unreleased", async ({
    page,
  }) => {
    const scenario = await seedPayoutScenario({
      invoiceStatus: "paid",
      deliverableApproved: true,
    });
    await stripe.failNext(STRIPE_ROUTES.createTransfer, { status: 400 });

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await confirmReleaseFromDetailPage(page, scenario.creator.name);
    await expect(page.getByText(/Stripe Transfer creation failed/)).toBeVisible(
      { timeout: 30_000 },
    );

    const failedRequest = (
      await stripe.requests(STRIPE_ROUTES.createTransfer)
    ).find(
      (entry) => entry.input.destination === scenario.creator.stripeAccountId,
    );
    expect(failedRequest?.injectedFailure).toBe(true);

    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
      include: { selfBilledInvoice: true },
    });
    expect(payout.stripeTransferId).toBeNull();
    expect(payout.selfBillingStatus).toBe("pending");
    expect(payout.selfBilledInvoice).toBeNull();

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page.getByRole("main").getByText("Ready to release."),
    ).toBeVisible();
  });

  test("flips creator verification when the Connect account webhook arrives", async ({
    page,
    request,
  }) => {
    const accountId = await stripe.seedConnectAccount();
    const creator = await seedCreator({ stripeAccountId: accountId });

    await page.goto(`/admin/creators/${creator.organizationId}`);
    const panel = overviewPanel(page);
    await expect(panel.getByText("Onboarding incomplete")).toBeVisible();

    await stripe.setAccountVerified(accountId);
    const response = await deliverConnectWebhook(
      request,
      connectAccountNotification("v2.core.account.updated", accountId),
    );
    expect(response.ok()).toBeTruthy();

    await expect
      .poll(async () => {
        const row = await prisma.creator.findUnique({
          where: { id: creator.creatorId },
        });
        return row?.stripeVerified;
      })
      .toBe(true);
    const row = await prisma.creator.findUnique({
      where: { id: creator.creatorId },
    });
    expect(row?.taxCountry).toBe("DE");

    await page.goto(`/admin/creators/${creator.organizationId}`);
    await expect(panel.getByText("Active", { exact: true })).toBeVisible();
  });
});
