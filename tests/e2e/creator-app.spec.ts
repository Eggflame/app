import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { uniqueSuffix } from "../helpers/seed";
import { addCreatorByEmail, waitForHydration } from "../helpers/ui";
import {
  connectAccountNotification,
  deliverConnectWebhook,
} from "../helpers/webhooks";
import { BASE_URL } from "../setup/sandbox";

const PASSWORD = "Creator-Pass1!";

test.describe("creator app", () => {
  test("an invited creator sets a password, connects Stripe and gets verified", async ({
    page,
    browser,
    request,
    stripe,
  }) => {
    const email = `creator-app-${uniqueSuffix()}@example.com`;
    const organizationId = await addCreatorByEmail(page, email);
    const creator = await prisma.creator.update({
      where: { organizationId },
      data: { taxCountry: "DE" },
    });
    await prisma.user.update({
      where: { email },
      data: { name: "Sam Rivera" },
    });

    const invitation = await prisma.verification.findFirstOrThrow({
      where: {
        identifier: { startsWith: "magic-link:" },
        value: { contains: `"email":"${email}"` },
      },
    });
    const token = invitation.identifier.slice("magic-link:".length);

    const context = await browser.newContext({ baseURL: BASE_URL });
    const creatorPage = await context.newPage();
    await creatorPage.route("https://fake.stripe.local/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "Stripe onboarding" }),
    );

    await creatorPage.goto(
      `/api/auth/magic-link/verify?token=${token}&callbackURL=${encodeURIComponent("/set-password")}&errorCallbackURL=${encodeURIComponent("/invitation-expired")}`,
    );
    await waitForHydration(creatorPage);
    await expect(creatorPage).toHaveURL(/\/set-password$/);
    await expect(creatorPage.getByLabel("Email")).toHaveValue(email);
    await expect(creatorPage.getByLabel("Email")).toBeDisabled();

    await creatorPage.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await creatorPage.getByLabel("Confirm Password").fill(PASSWORD);
    await creatorPage.getByRole("button", { name: "Set Password" }).click();

    await expect(creatorPage).toHaveURL(/\/creator$/, { timeout: 15_000 });
    const main = creatorPage.getByRole("main");
    await expect(
      main.getByRole("heading", { name: "Welcome back, Sam" }),
    ).toBeVisible();
    await expect(
      main.getByRole("heading", { name: "Set up payouts" }),
    ).toBeVisible();
    await expect(main.getByText("0 of 2")).toBeVisible();

    await main.getByRole("button", { name: "Connect with Stripe" }).click();
    await creatorPage.waitForURL(/^https:\/\/fake\.stripe\.local\/setup\/e\//);

    const connected = await prisma.creator.findUniqueOrThrow({
      where: { id: creator.id },
    });
    const accountId = connected.stripeAccountId;
    if (!accountId) throw new Error("Connect did not store a Stripe account");
    expect(creatorPage.url()).toBe(
      `https://fake.stripe.local/setup/e/${accountId}`,
    );

    await stripe.setAccountVerified(accountId);
    const response = await deliverConnectWebhook(
      request,
      connectAccountNotification("v2.core.account.updated", accountId),
    );
    expect(response.ok()).toBeTruthy();

    await creatorPage.goto("/");
    await waitForHydration(creatorPage);
    await expect(creatorPage).toHaveURL(/\/creator$/);
    await expect(
      main.getByRole("heading", { name: "Welcome back, Sam" }),
    ).toBeVisible();
    await expect(
      main.getByRole("heading", { name: "Set up payouts" }),
    ).toHaveCount(0);
    await expect(main.getByText("Nothing booked yet")).toBeVisible();

    await creatorPage.goto("/admin");
    await waitForHydration(creatorPage);
    await expect(
      creatorPage.getByText("This page could not be found."),
    ).toBeVisible();

    await context.close();
  });

  test("keeps admins out of the creator app", async ({ page }) => {
    await page.goto("/creator");
    await expect(page.getByText("This page could not be found.")).toBeVisible();
  });
});
