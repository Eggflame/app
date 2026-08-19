import type { Page } from "@playwright/test";
import { STRIPE_ROUTES } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedCreator, seedPayoutScenario } from "../helpers/seed";
import { confirm, expectToast, tabPanel } from "../helpers/ui";
import {
  connectAccountNotification,
  deliverConnectWebhook,
  deliverPlatformWebhook,
  stripeEvent,
} from "../helpers/webhooks";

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

async function approveDeliverableViaCampaignPage(
  page: Page,
  campaignId: string,
  creatorName: string,
): Promise<void> {
  await page.goto(`/admin/campaigns/${campaignId}`);
  const row = page
    .getByRole("main")
    .locator("li")
    .filter({ hasText: creatorName });
  await row.getByRole("button", { name: "Row actions" }).click();
  await page.getByRole("menuitem", { name: "Approve", exact: true }).click();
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

test.describe("payout release", () => {
  test("gates release until approval and payment, approving first", async ({
    page,
    request,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);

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
        const deliverable = await prisma.deliverable.findUniqueOrThrow({
          where: { lineItemId: scenario.lineItemId },
        });
        return deliverable.status;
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
});
