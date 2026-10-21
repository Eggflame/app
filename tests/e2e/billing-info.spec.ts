import { STRIPE_ROUTES } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import {
  seedBrand,
  seedCampaign,
  seedCreatorWithVerifiedConnect,
  uniqueSuffix,
} from "../helpers/seed";
import {
  expectToast,
  gotoHydrated,
  selectComboboxOption,
  tabPanel,
} from "../helpers/ui";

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

    await gotoHydrated(page, `/admin/brands/${brand.organizationId}`);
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

    await gotoHydrated(page, `/admin/brands/${brand.organizationId}`);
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

    await gotoHydrated(page, `/admin/brands/${brand.organizationId}`);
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
