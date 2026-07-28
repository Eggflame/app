import { expect, type Page, test } from "@playwright/test";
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
  seedCreatorWithVerifiedConnect,
} from "../helpers/seed";
import { deliverPlatformWebhook, stripeEvent } from "../helpers/webhooks";

const stripe = new FakeStripeClient();

async function activateThroughUi(
  page: Page,
  campaignId: string,
): Promise<void> {
  await page.goto(`/admin/campaigns/${campaignId}`);
  await page.getByRole("button", { name: "Activate campaign" }).click();
  await page.getByRole("button", { name: "Activate", exact: true }).click();
  await expect(
    page.getByText("Campaign activated", { exact: true }),
  ).toBeVisible({
    timeout: 15_000,
  });
}

async function seedActivatedCampaign(page: Page, amountCents: number) {
  const customerId = await stripe.seedCustomer();
  const brand = await seedBrand({ stripeCustomerId: customerId });
  const creator = await seedCreatorWithVerifiedConnect(stripe);
  const campaign = await seedCampaign(brand.brandId, [
    { creatorId: creator.creatorId, amountCents },
  ]);
  await activateThroughUi(page, campaign.campaignId);
  const invoice = await prisma.invoice.findFirstOrThrow({
    where: { campaignId: campaign.campaignId },
  });
  return { brand, creator, campaign, invoice };
}

test.describe("brand invoices", () => {
  let cookies: SessionCookie[];

  test.beforeAll(async () => {
    await stripe.reset();
    cookies = await signInAsAdmin();
  });

  test.beforeEach(async ({ context }) => {
    await applySessionCookies(context, cookies);
  });

  test("shows the draft invoice after activation and finalizes it from the invoice page", async ({
    page,
  }) => {
    const { brand, campaign, invoice } = await seedActivatedCampaign(
      page,
      75_000,
    );

    await page.goto(`/admin/invoices/${invoice.id}`);
    await expect(
      page
        .getByRole("heading", { name: brand.name })
        .locator("..")
        .getByText("draft", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("main").getByText("Pending finalization"),
    ).toBeVisible();
    await expect(
      page.getByRole("main").getByText(/Expected: .*750/),
    ).toBeVisible();
    await expect(
      page.getByRole("main").getByText("Draft, not yet sent to the brand."),
    ).toBeVisible();

    await page.getByRole("button", { name: "Finalize & send" }).click();
    await page.getByRole("button", { name: "Finalize", exact: true }).click();
    await expect(page.getByText("Invoice finalized")).toBeVisible({
      timeout: 15_000,
    });

    await page.goto(`/admin/invoices/${invoice.id}`);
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

    const finalizeCall = (
      await stripe.requests(STRIPE_ROUTES.finalizeInvoice)
    ).find(
      (request) =>
        request.path === `/v1/invoices/${invoice.stripeInvoiceId}/finalize`,
    );
    expect(finalizeCall).toBeDefined();

    const sendCall = (await stripe.requests(STRIPE_ROUTES.sendInvoice)).find(
      (request) =>
        request.path === `/v1/invoices/${invoice.stripeInvoiceId}/send`,
    );
    expect(sendCall).toBeDefined();

    const campaignAfterFinalize = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(campaignAfterFinalize.status).toBe("active");
  });

  test("invoice.paid webhook marks the invoice paid and completes the campaign", async ({
    page,
    request,
  }) => {
    const { campaign, invoice } = await seedActivatedCampaign(page, 50_000);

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

    const completed = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.campaignId },
    });
    expect(completed.status).toBe("completed");

    await page.goto(`/admin/campaigns/${campaign.campaignId}`);
    await expect(
      page
        .getByRole("heading", { name: campaign.name })
        .locator("..")
        .getByText("completed", { exact: true }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("main")
        .getByText(/Invoice paid/)
        .first(),
    ).toBeVisible();
  });
});
