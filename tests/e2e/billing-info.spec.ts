import type { Locator, Page } from "@playwright/test";
import { STRIPE_ROUTES } from "../fakes";
import { expect, test } from "../fixtures";
import { brandUserContext, seedBrandUser } from "../helpers/brand-app";
import { prisma } from "../helpers/db";
import {
  seedBrand,
  seedCampaign,
  seedCreatorWithVerifiedConnect,
  uniqueSuffix,
} from "../helpers/seed";
import { expectToast, selectComboboxOption, tabPanel } from "../helpers/ui";

test.describe("brand billing info", () => {
  test("saves billing details and syncs customer and tax id to Stripe", async ({
    page,
    stripe,
  }) => {
    const suffix = uniqueSuffix();
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const billingEmail = `billing-${suffix}@example.com`;
    const taxId = "DE123456789";

    await page.goto(`/admin/brands/${brand.organizationId}`);
    const panel = tabPanel(page, "overview");

    await panel.getByPlaceholder("ap@brand.com").fill(billingEmail);
    await panel.getByPlaceholder("Street address").fill("Musterstrasse 12");
    await panel.getByPlaceholder("City").fill("Berlin");
    await panel.getByPlaceholder("Postal code").fill("10115");
    await selectComboboxOption(page, "Country", "Germany", /Germany/, panel);
    const taxIdInput = panel.getByPlaceholder(
      "VAT / Tax identification number",
    );
    await taxIdInput.fill(taxId);
    await taxIdInput.blur();

    const save = panel.getByRole("button", { name: "Save changes" });
    await expect(save).toBeEnabled();
    await save.click();
    await expectToast(page, "Changes saved");

    const updated = await prisma.brand.findUniqueOrThrow({
      where: { id: brand.brandId },
    });
    expect(updated.billingEmail).toBe(billingEmail);
    expect(updated.billingAddress).toMatchObject({
      line1: "Musterstrasse 12",
      city: "Berlin",
      postalCode: "10115",
      country: "DE",
    });
    expect(updated.taxId).toBe(taxId);
    expect(updated.currency).toBe("EUR");

    expect(
      await stripe.lastRequest(STRIPE_ROUTES.updateCustomer),
    ).toMatchObject({
      path: `/v1/customers/${customerId}`,
      input: {
        email: billingEmail,
        address: {
          line1: "Musterstrasse 12",
          city: "Berlin",
          postal_code: "10115",
          country: "DE",
        },
      },
    });

    expect(await stripe.lastRequest(STRIPE_ROUTES.createTaxId)).toMatchObject({
      input: {
        owner: { customer: customerId },
        type: "eu_vat",
        value: taxId,
      },
    });
  });

  test("locks the currency once an invoice is finalized", async ({
    page,
    stripe,
  }) => {
    const customerId = await stripe.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);

    await page.goto(`/admin/brands/${brand.organizationId}`);
    const panel = tabPanel(page, "overview");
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

    const unchanged = await prisma.brand.findUniqueOrThrow({
      where: { id: brand.brandId },
      select: { currency: true },
    });
    expect(unchanged.currency).toBe("EUR");
  });
});

const US_ADDRESS = {
  line1: "1 Main St",
  line2: null,
  city: "Austin",
  state: null,
  postalCode: "73301",
  country: "US",
};

async function usBrand() {
  return await seedBrand({ billingAddress: US_ADDRESS });
}

async function refusesThenSavesRecipients(
  page: Page,
  form: Locator,
  billingEmail: string,
  brandId: string,
  savedToast: string,
) {
  const suffix = uniqueSuffix();
  const recipients = form.getByLabel("Extra invoice recipients");
  const save = form.getByRole("button", { name: "Save changes" });

  await recipients.fill(`finance-${suffix}@example.com\nnot-an-email`);
  await recipients.blur();
  await save.click();
  await expect(
    form.getByText("Not a valid email address: not-an-email"),
  ).toBeVisible();

  await recipients.fill(billingEmail.toUpperCase());
  await recipients.blur();
  await save.click();
  await expect(
    form.getByText(
      "Leave out the billing email. Stripe already sends every invoice to it.",
    ),
  ).toBeVisible();

  await recipients.fill(
    `Finance-${suffix}@example.com\nfinance-${suffix}@example.com, ops-${suffix}@example.com`,
  );
  await recipients.blur();
  await save.click();
  await expectToast(page, savedToast);

  await expect
    .poll(async () => {
      const brand = await prisma.brand.findUniqueOrThrow({
        where: { id: brandId },
      });
      return brand.invoiceRecipients;
    })
    .toEqual([`finance-${suffix}@example.com`, `ops-${suffix}@example.com`]);
}

test.describe("admin brand overview form", () => {
  test("the form refuses invalid addresses and the billing email, and removes duplicates", async ({
    page,
  }) => {
    const brand = await usBrand();
    await page.goto(`/admin/brands/${brand.organizationId}`);

    await refusesThenSavesRecipients(
      page,
      tabPanel(page, "overview"),
      brand.billingEmail,
      brand.brandId,
      "Changes saved",
    );
  });
});

test.describe("brand app billing settings", () => {
  test("the form refuses invalid addresses and the billing email, and removes duplicates", async ({
    browser,
  }) => {
    const brand = await usBrand();
    const member = await seedBrandUser(brand.organizationId);
    const context = await brandUserContext(browser, member.email);
    const page = await context.newPage();
    await page.goto("/brand/settings");

    await refusesThenSavesRecipients(
      page,
      page
        .getByRole("main")
        .locator("form")
        .filter({ has: page.getByLabel("Extra invoice recipients") }),
      brand.billingEmail,
      brand.brandId,
      "Billing details saved",
    );
    await context.close();
  });
});
