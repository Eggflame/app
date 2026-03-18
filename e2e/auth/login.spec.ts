import { expect, test } from "../fixtures";

test.describe("Login flow", () => {
  test("valid login redirects to dashboard", async ({ page }) => {
    // Clear storage state so we're unauthenticated
    await page.context().clearCookies();

    await page.goto("/login");
    await page.locator("#email").fill("admin@test.com");
    await page.locator("#password").fill("Test123!");
    await page.locator('button[type="submit"]').click();

    await expect(page).not.toHaveURL(/\/login/);
  });

  test("invalid password shows error", async ({ page }) => {
    await page.context().clearCookies();

    await page.goto("/login");
    await page.locator("#email").fill("admin@test.com");
    await page.locator("#password").fill("WrongPassword!");
    await page.locator('button[type="submit"]').click();

    // Should show error toast
    await expect(
      page.locator('[data-sonner-toast][data-type="error"]'),
    ).toBeVisible();
  });

  test("empty form shows validation errors", async ({ page }) => {
    await page.context().clearCookies();

    await page.goto("/login");

    // Click submit without filling form — browser native validation should prevent submission
    // The fields have `required` attribute, so we test by clearing and blurring
    await page.locator("#email").focus();
    await page.locator("#email").blur();
    await page.locator("#password").focus();
    await page.locator("#password").blur();
    await page.locator('button[type="submit"]').click();

    // Should still be on login page
    await expect(page).toHaveURL(/\/login/);
  });

  test("already authenticated user is redirected away from login", async ({
    adminPage,
  }) => {
    await adminPage.goto("/login");

    // Should be redirected away from login
    await expect(adminPage).not.toHaveURL(/\/login/);
  });
});
