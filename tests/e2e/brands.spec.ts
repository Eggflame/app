import type { Page } from "@playwright/test";
import { STRIPE_ROUTES } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedBrand, uniqueSuffix } from "../helpers/seed";
import {
  clearEditor,
  expectToast,
  gotoHydrated,
  selectComboboxOption,
  waitForHydration,
} from "../helpers/ui";

async function createBrandThroughForm(
  page: Page,
  name: string,
  ownerEmail: string,
  internalNotes?: string,
): Promise<void> {
  await gotoHydrated(page, "/admin/brands/new");

  const submit = page.getByRole("button", { name: "Create brand" });
  await selectComboboxOption(
    page,
    "Country",
    "United States",
    /United States \(US\)/,
  );
  await page.getByLabel("Brand name").fill(name);
  await page.getByLabel("Contact name").fill("E2E Brand Owner");
  await page.getByLabel("Contact email").fill(ownerEmail);
  await page.getByPlaceholder("Street address").fill("1 Test Street");
  await page.getByPlaceholder("City").fill("San Francisco");
  const postalCode = page.getByPlaceholder("Postal code");
  await postalCode.fill("94107");
  await postalCode.blur();
  if (internalNotes) {
    await page.locator("[data-slate-editor]").click();
    await page.keyboard.type(internalNotes);
  }
  await expect(submit).toBeEnabled();
  await submit.click();

  await expect(page).toHaveURL(/\/admin\/brands\/[0-9a-f]{24}$/, {
    timeout: 30_000,
  });
}

async function findSeededBrand(name: string) {
  const organization = await prisma.organization.findFirstOrThrow({
    where: { name },
  });
  return prisma.brand.findUniqueOrThrow({
    where: { organizationId: organization.id },
  });
}

test.describe("brand creation", () => {
  test("creates a brand through the form and a Stripe customer", async ({
    page,
    stripe,
  }) => {
    const suffix = uniqueSuffix();
    const name = `E2E Brand ${suffix}`;
    const ownerEmail = `brand-owner-${suffix}@example.com`;

    await createBrandThroughForm(page, name, ownerEmail);

    await expect(page.getByRole("main").getByText(name).first()).toBeVisible();

    const brand = await findSeededBrand(name);
    expect(brand.stripeCustomerId).toMatch(/^cus/);
    expect(brand.billingEmail).toBe(ownerEmail);
    expect(brand.currency).toBe("EUR");

    expect(
      await stripe.lastRequest(STRIPE_ROUTES.createCustomer),
    ).toMatchObject({
      injectedFailure: false,
      input: {
        name,
        email: ownerEmail,
        address: {
          line1: "1 Test Street",
          city: "San Francisco",
          postal_code: "94107",
          country: "US",
        },
      },
    });
  });

  test("still creates the brand when the Stripe customer create fails", async ({
    page,
    stripe,
  }) => {
    const suffix = uniqueSuffix();
    const name = `E2E Brand ${suffix}`;
    const ownerEmail = `brand-owner-${suffix}@example.com`;

    await stripe.failNext(STRIPE_ROUTES.createCustomer, { times: 3 });

    await createBrandThroughForm(page, name, ownerEmail);

    const brand = await findSeededBrand(name);
    expect(brand.stripeCustomerId).toBeNull();

    const attempts = await stripe.requests(STRIPE_ROUTES.createCustomer);
    expect(attempts.length).toBeGreaterThan(0);
    expect(attempts.every((request) => request.injectedFailure)).toBe(true);
  });

  test("saves internal notes entered on create and shows them on the overview", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const name = `E2E Brand ${suffix}`;
    const ownerEmail = `brand-owner-${suffix}@example.com`;
    const noteText = `Introduced via referral ${suffix}`;

    await createBrandThroughForm(page, name, ownerEmail, noteText);

    await expect(page.locator("[data-slate-editor]:visible")).toContainText(
      noteText,
    );

    const brand = await findSeededBrand(name);
    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: brand.organizationId },
    });
    expect(organization.internalNotes).toBe(noteText);
  });
});

test.describe("brand internal notes", () => {
  test("edits and persists internal notes", async ({ page }) => {
    const brand = await seedBrand();
    const noteText = `Prefers quarterly invoices ${uniqueSuffix()}`;

    await gotoHydrated(page, `/admin/brands/${brand.organizationId}`);

    const newName = `${brand.name} Renamed ${uniqueSuffix()}`;
    const editor = page.locator("[data-slate-editor]:visible");
    const saveButton = page.getByRole("button", { name: "Save changes" });
    await selectComboboxOption(
      page,
      "Country",
      "United States",
      /United States \(US\)/,
    );
    await page.getByPlaceholder("Brand name").fill(newName);
    await page.getByPlaceholder("ap@brand.com").fill(brand.billingEmail);
    await page.getByPlaceholder("Street address").fill("1 Test Street");
    await page.getByPlaceholder("City").fill("San Francisco");
    const postalCode = page.getByPlaceholder("Postal code");
    await postalCode.fill("94107");
    await postalCode.blur();
    await clearEditor(page, editor);
    await page.keyboard.type(noteText);
    await expect(saveButton).toBeEnabled();

    await saveButton.click();
    await expectToast(page, "Changes saved");

    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: brand.organizationId },
    });
    expect(organization.internalNotes).toBe(noteText);
    expect(organization.name).toBe(newName);

    await page.reload();
    await waitForHydration(page);
    await expect(editor).toContainText(noteText);
  });
});
