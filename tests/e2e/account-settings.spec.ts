import type { Page } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { expect, test } from "../fixtures";
import { applySessionCookies, signInWithEmail } from "../helpers/auth";
import { prisma } from "../helpers/db";
import { uniqueSuffix } from "../helpers/seed";
import { toast, waitForHydration } from "../helpers/ui";
import { BASE_URL } from "../setup/sandbox";

const PASSWORD = "Admin-Pass1!";
const NEW_PASSWORD = "Admin-Pass2!";

async function seedAdminUser() {
  const email = `admin-${uniqueSuffix()}@example.com`;
  const user = await prisma.user.create({
    data: { email, name: "Alex Admin", role: "admin", emailVerified: true },
  });
  await prisma.account.create({
    data: {
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password: await hashPassword(PASSWORD),
    },
  });
  return email;
}

async function fillPasswordForm(page: Page, current: string) {
  await page.getByLabel("Current password").fill(current);
  await page.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel("Confirm new password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
}

test.describe("account settings", () => {
  test("a wrong current password shows an error on its field", async ({
    page,
  }) => {
    await page.goto("/admin/settings/account");
    await waitForHydration(page);

    await fillPasswordForm(page, "not-my-password");

    const current = page.getByLabel("Current password");
    await expect(
      page.getByText("Current password is incorrect."),
    ).toBeVisible();
    await expect(current).toHaveAttribute("aria-invalid", "true");
    await expect(current).toBeFocused();
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
  });

  test("an admin changes their password", async ({ browser }) => {
    const email = await seedAdminUser();
    const context = await browser.newContext({ baseURL: BASE_URL });
    await applySessionCookies(context, await signInWithEmail(email, PASSWORD));
    const page = await context.newPage();
    await page.goto("/admin/settings/account");
    await waitForHydration(page);

    await fillPasswordForm(page, PASSWORD);

    await expect(toast(page, "Password changed")).toBeVisible();
    await signInWithEmail(email, NEW_PASSWORD);
    await context.close();
  });

  test("an error toast stays below the header until closed by keyboard", async ({
    browser,
  }) => {
    const context = await browser.newContext({ baseURL: BASE_URL });
    const page = await context.newPage();
    await page.clock.install();
    await page.goto("/login");
    await waitForHydration(page);

    await page.getByLabel("Email").fill(`nobody-${uniqueSuffix()}@example.com`);
    await page.getByLabel("Password", { exact: true }).fill("Wrong-Pass1!");
    await page.getByRole("button", { name: "Login" }).click();

    const error = page.locator('[data-sonner-toast][data-type="error"]');
    await expect(error).toBeVisible({ timeout: 30_000 });
    await page.clock.runFor(60_000);
    await expect(error).toBeVisible();

    await expect
      .poll(async () => (await error.boundingBox())?.y)
      .toBeGreaterThanOrEqual(64);
    expect((await error.boundingBox())?.y).toBeLessThan(160);

    await page.keyboard.press("Alt+KeyT");
    await page.keyboard.press("Tab");
    await expect(error).toBeFocused();
    await page.keyboard.press("Tab");
    const close = error.getByRole("button", { name: "Close toast" });
    await expect(close).toBeFocused();
    const toastBox = await error.boundingBox();
    const closeBox = await close.boundingBox();
    const viewport = page.viewportSize();
    if (!toastBox || !closeBox || !viewport) throw new Error("no layout");
    expect(toastBox.x + toastBox.width).toBeGreaterThan(viewport.width - 48);
    expect(closeBox.x).toBeGreaterThanOrEqual(toastBox.x);
    expect(closeBox.y).toBeGreaterThanOrEqual(toastBox.y);
    expect(closeBox.x + closeBox.width).toBeLessThanOrEqual(
      toastBox.x + toastBox.width,
    );
    expect(closeBox.y + closeBox.height).toBeLessThanOrEqual(
      toastBox.y + toastBox.height,
    );
    await page.keyboard.press("Enter");
    await expect(error).toHaveCount(0);
    await context.close();
  });
});
