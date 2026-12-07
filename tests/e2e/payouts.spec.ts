import type {
  APIRequestContext,
  APIResponse,
  Locator,
  Page,
} from "@playwright/test";
import { type FakeStripeClient, STRIPE_ROUTES } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import {
  seedCreator,
  seedCreatorWithVerifiedConnect,
  seedPayoutScenario,
} from "../helpers/seed";
import { confirm, expectToast, tabPanel } from "../helpers/ui";
import {
  connectAccountNotification,
  deliverConnectWebhook,
  deliverPlatformWebhook,
  stripeEvent,
} from "../helpers/webhooks";

async function payInvoiceAndDeliverWebhook(
  request: APIRequestContext,
  stripe: FakeStripeClient,
  stripeInvoiceId: string,
): Promise<APIResponse> {
  await stripe.payInvoice(stripeInvoiceId);
  return deliverPlatformWebhook(
    request,
    stripeEvent("invoice.paid", { id: stripeInvoiceId, object: "invoice" }),
  );
}

function releaseStatus(page: Page): Locator {
  return page.locator("#payout-release-status").getByRole("listitem");
}

async function approveDeliverableViaCampaignPage(
  page: Page,
  campaignId: string,
  creatorName: string,
): Promise<void> {
  await page.goto(`/admin/campaigns/${campaignId}?tab=deliverables`);
  const row = tabPanel(page, "deliverables")
    .getByRole("row")
    .filter({ hasText: creatorName });
  await row.getByRole("button", { name: "Approve", exact: true }).click();
  await expectToast(page, `Approved ${creatorName}'s deliverable`);
}

async function confirmReleaseFromDetailPage(
  page: Page,
  creatorName: string,
): Promise<void> {
  await confirm(page, {
    trigger: page.getByRole("button", {
      name: `Release payout to ${creatorName}`,
    }),
    title: "Release payout?",
    confirm: /^Release/,
  });
}

async function linkTransferFromDetailPage(
  page: Page,
  payoutId: string,
  transferId: string,
): Promise<void> {
  await page.goto(`/admin/payouts/${payoutId}`);
  const main = page.getByRole("main");
  await main.getByPlaceholder("tr_...").fill(transferId);
  await main.getByRole("button", { name: "Link", exact: true }).click();
}

async function openReleaseAnywayDialog(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Release anyway" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(
    dialog.getByText("Release before the brand pays?"),
  ).toBeVisible();
  return dialog;
}

async function seedAutoPayoutWithPendingFunds(
  request: APIRequestContext,
  stripe: FakeStripeClient,
) {
  const scenario = await seedPayoutScenario(stripe, {
    deliverableApproved: true,
  });
  await prisma.creator.update({
    where: { id: scenario.creator.creatorId },
    data: { payoutMode: "auto" },
  });

  await stripe.payInvoice(scenario.stripeInvoiceId, {
    fundsAvailableInDays: 5,
  });
  const response = await deliverPlatformWebhook(
    request,
    stripeEvent("invoice.paid", {
      id: scenario.stripeInvoiceId,
      object: "invoice",
    }),
  );
  expect(response.ok()).toBeTruthy();

  return scenario;
}

test.describe("payout release", () => {
  test("gates release until approval and payment, approving first", async ({
    page,
    request,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(releaseStatus(page)).toHaveText([
      "Approve the deliverable before releasing this payout",
      "Invoice must be paid first",
    ]);
    await expect(page.getByRole("button", { name: /^Release/ })).toBeDisabled();

    await approveDeliverableViaCampaignPage(
      page,
      scenario.campaign.campaignId,
      scenario.creator.name,
    );
    await expect
      .poll(async () => {
        const deliverable = await prisma.deliverable.findUniqueOrThrow({
          where: { lineItemId: scenario.lineItemId },
        });
        return deliverable.status;
      })
      .toBe("approved");

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(releaseStatus(page)).toHaveText([
      "Invoice must be paid first",
    ]);
    await expect(
      page.getByRole("button", { name: "Release anyway" }),
    ).toBeEnabled();

    const response = await payInvoiceAndDeliverWebhook(
      request,
      stripe,
      scenario.stripeInvoiceId,
    );
    expect(response.ok()).toBeTruthy();

    const invoice = await prisma.invoice.findUniqueOrThrow({
      where: { stripeInvoiceId: scenario.stripeInvoiceId },
    });
    expect(invoice.stripeInvoiceStatus).toBe("paid");
    expect(invoice.stripeInvoicePaidAt).not.toBeNull();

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
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);

    const response = await payInvoiceAndDeliverWebhook(
      request,
      stripe,
      scenario.stripeInvoiceId,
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
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
    });

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page.getByRole("main").getByText("Ready to release."),
    ).toBeVisible();
    await confirmReleaseFromDetailPage(page, scenario.creator.name);
    // Release fans out to a transfer, a self-billed invoice and its payment.
    await expectToast(
      page,
      new RegExp(`Released .* to ${scenario.creator.name}`),
      { timeout: 30_000 },
    );

    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
      include: { selfBilledInvoice: true },
    });
    const transferId = payout.stripeTransferId ?? "";
    expect(transferId).toMatch(/^tr/);
    expect(payout.stripeTransferAmount).toBe(50_000);
    expect(payout.selfBillingStatus).toBe("issued");
    expect(payout.selfBilledInvoice).not.toBeNull();

    expect(
      await stripe.lastRequest(STRIPE_ROUTES.createTransfer),
    ).toMatchObject({
      input: {
        destination: scenario.creator.stripeAccountId,
        amount: "50000",
        currency: "eur",
        metadata: { payout_id: scenario.payoutId },
      },
    });

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(page.getByRole("main").getByText("Transfer ID")).toBeVisible();
    await expect(
      page.getByRole("main").getByText(transferId).first(),
    ).toBeVisible();
  });

  test("releases before the brand pays after the admin confirms the warning", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe, {
      deliverableApproved: true,
    });

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    const dialog = await openReleaseAnywayDialog(page);
    await expect(
      dialog.getByText("The brand invoice is not paid yet."),
    ).toBeVisible();
    await expect(
      dialog.getByText(
        "out of the platform's Stripe balance, which can hold funds from other campaigns' invoices",
      ),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Release anyway" }).click();
    await expectToast(
      page,
      new RegExp(`Released .* to ${scenario.creator.name}`),
      { timeout: 30_000 },
    );

    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
      include: { selfBilledInvoice: true },
    });
    expect(payout.stripeTransferId).toMatch(/^tr/);
    expect(payout.stripeTransferAmount).toBe(50_000);
    expect(payout.selfBillingStatus).toBe("issued");
    expect(payout.selfBilledInvoice).not.toBeNull();

    expect(await stripe.requestCount(STRIPE_ROUTES.createTransfer)).toBe(1);
    const transfer = await stripe.lastRequest(STRIPE_ROUTES.createTransfer);
    expect(transfer).toMatchObject({
      input: {
        destination: scenario.creator.stripeAccountId,
        amount: "50000",
        currency: "eur",
        metadata: { payout_id: scenario.payoutId },
      },
    });
    expect(transfer?.input).not.toHaveProperty("source_transaction");

    const invoice = await prisma.invoice.findUniqueOrThrow({
      where: { stripeInvoiceId: scenario.stripeInvoiceId },
    });
    expect(invoice.stripeInvoiceStatus).toBe("open");
    const campaign = await prisma.campaign.findUniqueOrThrow({
      where: { id: scenario.campaign.campaignId },
    });
    expect(campaign.status).toBe("active");
  });

  test("keeps the payout releasable when the balance is short for an early release", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe, {
      deliverableApproved: true,
    });
    await stripe.setBalance([{ amount: 20_000, currency: "eur" }]);

    try {
      await page.goto(`/admin/payouts/${scenario.payoutId}`);
      const dialog = await openReleaseAnywayDialog(page);
      await dialog.getByRole("button", { name: "Release anyway" }).click();
      await expectToast(page, /Stripe balance is .* short\. Top up in Stripe/, {
        timeout: 30_000,
      });
    } finally {
      await stripe.setBalance([
        { amount: 100_000_000, currency: "eur" },
        { amount: 100_000_000, currency: "usd" },
      ]);
    }

    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
      include: { selfBilledInvoice: true },
    });
    expect(payout.stripeTransferId).toBeNull();
    expect(payout.selfBilledInvoice).toBeNull();

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page.getByRole("button", { name: "Release anyway" }),
    ).toBeEnabled();
  });

  test("releases with source_transaction on a new key after an early release was refused for balance", async ({
    page,
    request,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe, {
      deliverableApproved: true,
    });
    await stripe.setBalance([{ amount: 20_000, currency: "eur" }]);

    try {
      await page.goto(`/admin/payouts/${scenario.payoutId}`);
      const dialog = await openReleaseAnywayDialog(page);
      await dialog.getByRole("button", { name: "Release anyway" }).click();
      await expectToast(page, /Stripe balance is .* short\. Top up in Stripe/, {
        timeout: 30_000,
      });
    } finally {
      await stripe.setBalance([
        { amount: 100_000_000, currency: "eur" },
        { amount: 100_000_000, currency: "usd" },
      ]);
    }

    const response = await payInvoiceAndDeliverWebhook(
      request,
      stripe,
      scenario.stripeInvoiceId,
    );
    expect(response.ok()).toBeTruthy();

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await confirmReleaseFromDetailPage(page, scenario.creator.name);
    await expectToast(
      page,
      new RegExp(`Released .* to ${scenario.creator.name}`),
      { timeout: 30_000 },
    );

    const transfers = await stripe.requests(STRIPE_ROUTES.createTransfer);
    expect(
      transfers.map((transfer) => ({
        key: transfer.idempotencyKey,
        status: transfer.status,
        pinned: "source_transaction" in transfer.input,
      })),
    ).toEqual([
      { key: `payout-${scenario.payoutId}`, status: 400, pinned: false },
      { key: `payout-${scenario.payoutId}-retry-1`, status: 200, pinned: true },
    ]);

    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
    });
    expect(payout.stripeTransferId).toMatch(/^tr/);
    expect(payout.transferRefusals).toBe(1);
    expect(payout.transferAttemptedAt).toBeInstanceOf(Date);
    expect(await stripe.requests(STRIPE_ROUTES.listTransfers)).toHaveLength(1);
  });

  test("offers the early release on the campaign settlement row", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe, {
      deliverableApproved: true,
    });

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}?tab=payouts`,
    );
    await tabPanel(page, "payouts")
      .getByRole("row")
      .filter({ hasText: scenario.creator.name })
      .getByRole("button", { name: "Row actions" })
      .click();
    await expect(
      page.getByRole("menuitem", { name: "Release payout" }),
    ).toHaveCount(0);
    const dialog = await confirm(page, {
      trigger: page.getByRole("menuitem", { name: "Release anyway" }),
      title: "Release before the brand pays?",
      confirm: "Release anyway",
    });
    await expect(dialog).toBeHidden();
    await expectToast(
      page,
      new RegExp(`Released .* to ${scenario.creator.name}`),
      { timeout: 30_000 },
    );

    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
    });
    expect(payout.stripeTransferId).toMatch(/^tr/);
  });

  test("does not offer the early release before the deliverable is approved", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(releaseStatus(page)).toHaveText([
      "Approve the deliverable before releasing this payout",
      "Invoice must be paid first",
    ]);
    await expect(
      page.getByRole("button", { name: "Release anyway" }),
    ).toHaveCount(0);
  });

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 375, height: 667 },
  ]) {
    test(`keeps the release button next to its blockers at ${viewport.width}px`, async ({
      page,
      stripe,
    }) => {
      const scenario = await seedPayoutScenario(stripe);
      await page.setViewportSize(viewport);

      await page.goto(`/admin/payouts/${scenario.payoutId}`);
      const release = page.getByRole("button", { name: /^Release/ });
      await expect(release).toBeDisabled();
      await expect(release).toHaveAccessibleDescription(
        "Approve the deliverable before releasing this payout Invoice must be paid first",
      );

      const status = await page.locator("#payout-release-status").boundingBox();
      const button = await release.boundingBox();
      expect(status).not.toBeNull();
      expect(button).not.toBeNull();
      if (!status || !button) return;
      const gap = button.x - (status.x + status.width);
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThanOrEqual(24);
      expect(status.x).toBeGreaterThanOrEqual(0);
      expect(button.x + button.width).toBeLessThanOrEqual(viewport.width);
    });
  }

  test("refuses release when the creator account is unverified on Stripe", async ({
    page,
    stripe,
  }) => {
    // `stripeVerified` is set locally but the Connect account never completed
    // onboarding, so the pre-flight check on Stripe is what must stop this.
    const accountId = await stripe.seedConnectAccount();
    const creator = await seedCreator({
      stripeAccountId: accountId,
      stripeVerified: true,
    });
    const scenario = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
      creator: { ...creator, stripeAccountId: accountId },
    });

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page.getByRole("main").getByText("Ready to release."),
    ).toBeVisible();
    await confirmReleaseFromDetailPage(page, creator.name);
    await expectToast(page, /is not verified on Stripe/);

    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
    });
    expect(payout.stripeTransferId).toBeNull();

    expect(await stripe.requestCount(STRIPE_ROUTES.createTransfer)).toBe(0);
  });

  test("surfaces a transfer failure and leaves the payout unreleased", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
    });
    await stripe.failNext(STRIPE_ROUTES.createTransfer, { status: 400 });

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await confirmReleaseFromDetailPage(page, scenario.creator.name);
    await expectToast(page, /Stripe Transfer creation failed/, {
      timeout: 30_000,
    });

    expect(
      await stripe.lastRequest(STRIPE_ROUTES.createTransfer),
    ).toMatchObject({
      injectedFailure: true,
      input: { destination: scenario.creator.stripeAccountId },
    });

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
    stripe,
  }) => {
    const accountId = await stripe.seedConnectAccount();
    const creator = await seedCreator({ stripeAccountId: accountId });

    await page.goto(`/admin/creators/${creator.organizationId}`);
    const panel = tabPanel(page, "overview");
    await expect(panel.getByText("Onboarding incomplete")).toBeVisible();

    await stripe.setAccountVerified(accountId);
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
        return {
          stripeVerified: row.stripeVerified,
          taxCountry: row.taxCountry,
        };
      })
      .toEqual({ stripeVerified: true, taxCountry: "DE" });

    await page.goto(`/admin/creators/${creator.organizationId}`);
    await expect(panel.getByText("Active", { exact: true })).toBeVisible();
  });

  test("auto-releases an approved payout once the invoice is paid, even before its funds have landed", async ({
    page,
    request,
    stripe,
  }) => {
    const scenario = await seedAutoPayoutWithPendingFunds(request, stripe);

    const invoice = await prisma.invoice.findUniqueOrThrow({
      where: { stripeInvoiceId: scenario.stripeInvoiceId },
    });
    expect(invoice.stripeInvoiceStatus).toBe("paid");
    expect(invoice.fundsAvailableAt?.getTime() ?? 0).toBeGreaterThan(
      Date.now(),
    );

    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
    });
    expect(payout.stripeTransferId).toMatch(/^tr/);
    expect(await stripe.requestCount(STRIPE_ROUTES.createTransfer)).toBe(1);

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page.getByRole("main").getByText(/Funds available on/),
    ).not.toBeVisible();
  });

  test("sweeps and releases a balance-short auto payout once balance.available fires, without waiting for the funds date", async ({
    request,
    stripe,
  }) => {
    await stripe.setBalance([{ amount: 0, currency: "eur" }]);
    const scenario = await seedAutoPayoutWithPendingFunds(request, stripe);

    const held = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
    });
    expect(held.stripeTransferId).toBeNull();

    await stripe.setBalance([{ amount: 100_000_000, currency: "eur" }]);
    const response = await deliverPlatformWebhook(
      request,
      stripeEvent("balance.available", { object: "balance" }),
    );
    expect(response.ok()).toBeTruthy();

    await expect
      .poll(
        async () => {
          const payout = await prisma.payout.findUniqueOrThrow({
            where: { id: scenario.payoutId },
          });
          return payout.stripeTransferId;
        },
        { timeout: 30_000 },
      )
      .toMatch(/^tr/);

    const transfers = await stripe.requests(STRIPE_ROUTES.createTransfer);
    expect(
      transfers.map((transfer) => [transfer.idempotencyKey, transfer.status]),
    ).toEqual([
      [`payout-${scenario.payoutId}`, 400],
      [`payout-${scenario.payoutId}-retry-1`, 200],
    ]);
  });
});

test.describe("linking a dashboard-created transfer", () => {
  test("links the transfer, issues the self-billed invoice and completes the campaign", async ({
    page,
    stripe,
  }) => {
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    const scenario = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
      creator,
    });
    const transferId = await stripe.seedTransfer({
      destination: creator.stripeAccountId,
      amount: 50_000,
      currency: "eur",
    });

    await page.goto(`/admin/payouts/${scenario.payoutId}`);
    await expect(
      page.getByRole("main").getByText("Amount includes 21% VAT"),
    ).toHaveCount(0);
    await linkTransferFromDetailPage(page, scenario.payoutId, transferId);
    await expectToast(page, "Transfer linked");

    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
      include: { selfBilledInvoice: true, campaign: true },
    });
    expect(payout).toMatchObject({
      stripeTransferId: transferId,
      stripeTransferAmount: 50_000,
      stripeTransferCurrency: "eur",
      creatorCurrency: "eur",
      creatorCurrencyAmount: 50_000,
      selfBillingStatus: "issued",
      selfBilledInvoice: {
        stripeAccountId: creator.stripeAccountId,
        stripeInvoiceStatus: "paid",
        stripeInvoiceAmount: 50_000,
      },
      campaign: { status: "completed" },
    });

    const tagged = await stripe.requests(STRIPE_ROUTES.updateTransfer);
    expect(tagged[0]).toMatchObject({
      path: `/v1/transfers/${transferId}`,
      input: {
        metadata: {
          payout_id: scenario.payoutId,
          campaign_id: scenario.campaign.campaignId,
        },
      },
    });
    expect(await stripe.requestCount(STRIPE_ROUTES.createTransfer)).toBe(0);

    const main = page.getByRole("main");
    await expect(main.getByText("Transfer ID")).toBeVisible();
    await expect(main.getByText(transferId).first()).toBeVisible();
    await expect(main.getByPlaceholder("tr_...")).toHaveCount(0);
  });

  test("shows an inline error for a transfer to another connected account", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe, {
      invoiceStatus: "paid",
      deliverableApproved: true,
    });
    const otherAccount = await stripe.seedConnectAccount({ verified: true });
    const transferId = await stripe.seedTransfer({
      destination: otherAccount,
      amount: 50_000,
      currency: "eur",
    });

    await linkTransferFromDetailPage(page, scenario.payoutId, transferId);

    await expect(
      page
        .getByRole("main")
        .getByRole("alert")
        .filter({ hasText: `Transfer ${transferId} went to ${otherAccount}` }),
    ).toBeVisible();

    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: scenario.payoutId },
    });
    expect(payout.stripeTransferId).toBeNull();
    expect(payout.selfBillingStatus).not.toBe("failed");
    expect(await stripe.requestCount(STRIPE_ROUTES.updateTransfer)).toBe(0);
  });
});

test.describe("payout transfer uniqueness", () => {
  test("the database refuses a second payout with the same transfer", async ({
    stripe,
  }) => {
    const first = await seedPayoutScenario(stripe, {});
    const second = await seedPayoutScenario(stripe, {});
    const transferId = `tr_dup_${first.payoutId}`;

    await prisma.payout.update({
      where: { id: first.payoutId },
      data: { stripeTransferId: transferId },
    });

    await expect(
      prisma.payout.update({
        where: { id: second.payoutId },
        data: { stripeTransferId: transferId },
      }),
    ).rejects.toMatchObject({ code: "P2002" });

    await prisma.payout.update({
      where: { id: first.payoutId },
      data: { stripeTransferId: null },
    });
    await prisma.payout.update({
      where: { id: second.payoutId },
      data: { stripeTransferId: null },
    });
    const unlinked = await prisma.payout.findMany({
      where: { id: { in: [first.payoutId, second.payoutId] } },
    });
    expect(unlinked).toHaveLength(2);
  });
});
