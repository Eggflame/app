import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { uniqueSuffix } from "../helpers/seed";
import {
  addCreatorByEmail,
  expectToast,
  waitForHydration,
} from "../helpers/ui";
import { BASE_URL } from "../setup/sandbox";

async function resetPassword(page: Page, email: string, password: string) {
  await page.goto("/forgot-password");
  await waitForHydration(page);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send Reset Link" }).click();
  await expect(page.getByText("Reset link sent")).toBeVisible();

  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const verification = await prisma.verification.findFirstOrThrow({
    where: {
      identifier: { startsWith: "reset-password:" },
      value: user.id,
    },
  });
  const token = verification.identifier.slice("reset-password:".length);

  await page.goto(`/reset-password?token=${token}`);
  await waitForHydration(page);
  await page
    .getByPlaceholder("Enter your new password", { exact: true })
    .fill(password);
  await page.getByPlaceholder("Re-enter your new password").fill(password);
  await page.getByRole("button", { name: "Reset Password" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

async function submitLogin(page: Page, email: string, password: string) {
  await page.goto("/login");
  await waitForHydration(page);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Login" }).click();
}

async function logIn(page: Page, email: string, password: string) {
  await submitLogin(page, email, password);
  await expect(page).toHaveURL(/\/creator\/onboarding$/);
  await expect(page.getByText("Invalid email or password")).toHaveCount(0);
}

test.describe("password reset before opening the invite", () => {
  test("an invited creator can log in with the new password", async ({
    page,
    browser,
  }) => {
    const email = `reset-invited-${uniqueSuffix()}@example.com`;
    await addCreatorByEmail(page, email);
    const context = await browser.newContext({ baseURL: BASE_URL });
    const creatorPage = await context.newPage();

    await resetPassword(creatorPage, email, "Reset-Pass1!");
    await logIn(creatorPage, email, "Reset-Pass1!");

    await context.close();
  });

  test("a creator who has a password but no verified email recovers by resetting again", async ({
    page,
    browser,
  }) => {
    const email = `reset-stuck-${uniqueSuffix()}@example.com`;
    await addCreatorByEmail(page, email);
    const context = await browser.newContext({ baseURL: BASE_URL });
    const creatorPage = await context.newPage();

    await resetPassword(creatorPage, email, "Stuck-Pass1!");
    await prisma.user.update({
      where: { email },
      data: { emailVerified: false },
    });
    await submitLogin(creatorPage, email, "Stuck-Pass1!");
    await expectToast(creatorPage, "Invalid email or password");

    await resetPassword(creatorPage, email, "Fresh-Pass1!");
    await logIn(creatorPage, email, "Fresh-Pass1!");

    await context.close();
  });
});
