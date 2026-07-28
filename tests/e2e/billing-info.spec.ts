import { expect, type Locator, type Page, test } from "@playwright/test";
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
  uniqueSuffix,
} from "../helpers/seed";

const stripe = new FakeStripeClient();

function hydratedOverviewPanel(page: Page): Locator {
  return page.locator('[id^="radix-_r_"][id$="-content-overview"]');
}

async function selectComboboxOption(
  page: Page,
  scope: Locator,
  placeholder: string,
  query: string,
  optionName: RegExp,
): Promise<void> {
  const input = scope.getByPlaceholder(placeholder);
  await input.click();
  await input.pressSequentially(query);
  await page.getByRole("option", { name: optionName }).click();
}

test.describe("brand billing info", () => {
  let cookies: SessionCookie[];

  test.beforeAll(async () => {
    await stripe.reset();
    cookies = await signInAsAdmin();
  });

  test.beforeEach(async ({ context }) => {
    await applySessionCookies(context, cookies);
  });

  test("saves billing details and syncs customer and tax id to Stripe", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const billingEmail = `billing-${suffix}@example.com`;
    const taxId = "DE123456789";

    await page.goto(`/admin/brands/${brand.organizationId}`);
    const panel = hydratedOverviewPanel(page);

    await panel.getByPlaceholder("ap@brand.com").fill(billingEmail);
    await panel.getByPlaceholder("Street address").fill("Musterstrasse 12");
    await panel.getByPlaceholder("City").fill("Berlin");
    await panel.getByPlaceholder("Postal code").fill("10115");
    await selectComboboxOption(page, panel, "Country", "Germany", /Germany/);
    const taxIdInput = panel.getByPlaceholder("VAT / Tax identification number");
    await taxIdInput.fill(taxId);
    await taxIdInput.blur();

    const save = panel.getByRole("button", { name: "Save changes" });
    await expect(save).toBeEnabled();
    await save.click();
    await expect(page.getByText("Changes saved")).toBeVisible({
      timeout: 15_000,
    });

    const updated = await prisma.brand.findUnique({
      where: { id: brand.brandId },
    });
    expect(updated?.billingEmail).toBe(billingEmail);
    expect(updated?.billingAddress).toMatchObject({
      line1: "Musterstrasse 12",
      city: "Berlin",
      postalCode: "10115",
      country: "DE",
    });
    expect(updated?.taxId).toBe(taxId);
    expect(updated?.currency).toBe("EUR");

    const customerUpdate = (
      await stripe.requests(STRIPE_ROUTES.updateCustomer)
    ).find((request) => request.path === `/v1/customers/${customerId}`);
    expect(customerUpdate).toBeDefined();
    expect(customerUpdate?.input.email).toBe(billingEmail);
    expect(customerUpdate?.input.address).toMatchObject({
      line1: "Musterstrasse 12",
      city: "Berlin",
      postal_code: "10115",
      country: "DE",
    });

    const taxIdCreate = (await stripe.requests(STRIPE_ROUTES.createTaxId)).find(
      (request) =>
        (request.input.owner as { customer?: string }).customer === customerId,
    );
    expect(taxIdCreate).toBeDefined();
    expect(taxIdCreate?.input.type).toBe("eu_vat");
    expect(taxIdCreate?.input.value).toBe(taxId);
  });

  test("locks the currency once an invoice is finalized", async ({ page }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);

    await page.goto(`/admin/brands/${brand.organizationId}`);
    const panel = hydratedOverviewPanel(page);
    const currencyInput = panel.getByPlaceholder("Currency");
    await expect(currencyInput).toBeEnabled();
    await expect(
      panel.getByText("Locks once the first invoice is finalized", {
        exact: false,
      }),
    ).toBeVisible();

    await prisma.invoice.create({
      data: {
        stripeInvoiceId: `in_seed_${uniqueSuffix()}`,
        brandId: brand.brandId,
        campaignId: campaign.campaignId,
        currency: campaign.currency,
        stripeInvoiceStatus: "open",
      },
    });

    await page.goto(`/admin/brands/${brand.organizationId}`);
    await expect(currencyInput).toBeDisabled();
    await expect(
      panel.getByText("Locked by the first finalized invoice."),
    ).toBeVisible();

    const unchanged = await prisma.brand.findUnique({
      where: { id: brand.brandId },
      select: { currency: true },
    });
    expect(unchanged?.currency).toBe("EUR");
  });
});
