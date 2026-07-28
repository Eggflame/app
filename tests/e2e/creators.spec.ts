import { expect, type Page, test } from "@playwright/test";
import { FakeStripeClient, STRIPE_ROUTES } from "../fakes";
import {
  applySessionCookies,
  type SessionCookie,
  signInAsAdmin,
} from "../helpers/auth";
import { prisma, seedCreator, uniqueSuffix } from "../helpers/seed";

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

test.describe("creator creation and onboarding", () => {
  let cookies: SessionCookie[];

  test.beforeAll(async () => {
    await stripe.reset();
    cookies = await signInAsAdmin();
  });

  test.beforeEach(async ({ context }) => {
    await applySessionCookies(context, cookies);
  });

  test("creates a creator with a channel and a v2 core account", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const name = `E2E Creator ${suffix}`;
    const ownerEmail = `creator-owner-${suffix}@example.com`;
    const handle = `@handle-${suffix}`;

    await page.goto("/admin/creators/new");

    await page.getByLabel("Creator name").fill(name);
    await page.getByLabel("Owner name").fill("E2E Creator Owner");
    await page.getByLabel("Owner email").fill(ownerEmail);
    await selectComboboxOption(page, "Country", "Germany", /Germany/);
    await page.getByPlaceholder("@handle").fill(handle);

    const submit = page.getByRole("button", { name: "Create creator" });
    await expect(submit).toBeEnabled();
    await submit.click();

    await expect(page).toHaveURL(/\/admin\/creators\/[0-9a-f]{24}$/, {
      timeout: 30_000,
    });

    const organization = await prisma.organization.findFirst({
      where: { name },
    });
    expect(organization).not.toBeNull();
    const creator = await prisma.creator.findUnique({
      where: { organizationId: organization?.id ?? "" },
      include: { channels: true },
    });
    expect(creator).not.toBeNull();
    expect(creator?.stripeAccountId).toMatch(/^acct/);
    expect(creator?.taxCountry).toBe("DE");
    expect(creator?.channels).toHaveLength(1);
    expect(creator?.channels[0]).toMatchObject({
      platform: "youtube",
      handle,
    });

    const accountCreate = (
      await stripe.requests(STRIPE_ROUTES.createAccount)
    ).find(
      (request) =>
        (request.json as { contact_email?: string }).contact_email ===
        ownerEmail,
    );
    expect(accountCreate).toBeDefined();
    const body = accountCreate?.json as {
      display_name?: string;
      identity?: { country?: string };
      metadata?: { organizationId?: string };
    };
    expect(body.display_name).toBe(name);
    expect(body.identity?.country).toBe("de");
    expect(body.metadata?.organizationId).toBe(organization?.id);
  });

  test("generates an onboarding link that opens the onboarding page", async ({
    page,
  }) => {
    const accountId = await stripe.seedConnectAccount();
    const creator = await seedCreator({ stripeAccountId: accountId });

    await page.goto(`/admin/creators/${creator.organizationId}`);

    await page.getByRole("button", { name: "Get onboarding link" }).click();

    const linkInput = page.locator("input[readonly]");
    await expect(linkInput).toBeVisible({ timeout: 15_000 });
    const url = await linkInput.inputValue();
    expect(url).toContain("/stripe/onboarding/");

    await page.goto(url);
    await expect(
      page.getByRole("button", { name: "Set up your payment account" }),
    ).toBeVisible();

    await page.goto(`${url}tampered`);
    await expect(page.getByText("This link isn't valid")).toBeVisible();
  });
});
