import { expect, type Page, test } from "@playwright/test";
import { FakeStripeClient, STRIPE_ROUTES } from "../fakes";
import {
  applySessionCookies,
  type SessionCookie,
  signInAsAdmin,
} from "../helpers/auth";
import { prisma, uniqueSuffix } from "../helpers/seed";

const stripe = new FakeStripeClient();

async function selectComboboxOption(
  page: Page,
  placeholder: string,
  query: string,
  optionName: RegExp,
): Promise<void> {
  const input = page.getByPlaceholder(placeholder);
  await input.click();
  await input.pressSequentially(query);
  await page.getByRole("option", { name: optionName }).click();
}

async function createBrandThroughForm(
  page: Page,
  name: string,
  ownerEmail: string,
): Promise<void> {
  await page.goto("/admin/brands/new");

  await page.getByLabel("Brand name").fill(name);
  await page.getByLabel("Contact name").fill("E2E Brand Owner");
  await page.getByLabel("Contact email").fill(ownerEmail);
  await page.getByPlaceholder("Street address").fill("1 Test Street");
  await page.getByPlaceholder("City").fill("San Francisco");
  await page.getByPlaceholder("Postal code").fill("94107");
  await selectComboboxOption(
    page,
    "Country",
    "United States",
    /United States \(US\)/,
  );

  const submit = page.getByRole("button", { name: "Create brand" });
  await expect(submit).toBeEnabled();
  await submit.click();

  await expect(page).toHaveURL(/\/admin\/brands\/[0-9a-f]{24}$/, {
    timeout: 30_000,
  });
}

async function findSeededBrand(name: string) {
  const organization = await prisma.organization.findFirst({
    where: { name },
  });
  expect(organization).not.toBeNull();
  const brand = await prisma.brand.findUnique({
    where: { organizationId: organization?.id ?? "" },
  });
  expect(brand).not.toBeNull();
  return brand;
}

test.describe("brand creation", () => {
  let cookies: SessionCookie[];

  test.beforeAll(async () => {
    await stripe.reset();
    cookies = await signInAsAdmin();
  });

  test.beforeEach(async ({ context }) => {
    await applySessionCookies(context, cookies);
  });

  test("creates a brand through the form and a Stripe customer", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const name = `E2E Brand ${suffix}`;
    const ownerEmail = `brand-owner-${suffix}@example.com`;

    await createBrandThroughForm(page, name, ownerEmail);

    await expect(page.getByText(name).first()).toBeVisible();

    const brand = await findSeededBrand(name);
    expect(brand?.stripeCustomerId).toMatch(/^cus/);
    expect(brand?.billingEmail).toBe(ownerEmail);
    expect(brand?.currency).toBe("EUR");

    const recorded = (await stripe.requests(STRIPE_ROUTES.createCustomer)).find(
      (request) => request.input.name === name,
    );
    expect(recorded).toBeDefined();
    expect(recorded?.input.email).toBe(ownerEmail);
    expect(recorded?.input.address).toMatchObject({
      line1: "1 Test Street",
      city: "San Francisco",
      postal_code: "94107",
      country: "US",
    });
    expect(recorded?.injectedFailure).toBe(false);
  });

  test("still creates the brand when the Stripe customer create fails", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const name = `E2E Brand ${suffix}`;
    const ownerEmail = `brand-owner-${suffix}@example.com`;

    await stripe.failNext(STRIPE_ROUTES.createCustomer, { times: 3 });

    await createBrandThroughForm(page, name, ownerEmail);

    const brand = await findSeededBrand(name);
    expect(brand?.stripeCustomerId).toBeNull();

    const attempts = (
      await stripe.requests(STRIPE_ROUTES.createCustomer)
    ).filter((request) => request.input.name === name);
    expect(attempts.length).toBeGreaterThan(0);
    expect(attempts.every((request) => request.injectedFailure)).toBe(true);
  });
});
