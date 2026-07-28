import { expect, test } from "@playwright/test";
import { applySessionCookies, signInAsAdmin } from "../helpers/auth";

test.describe("seeded admin session", () => {
  test("unauthenticated /admin/brands redirects to /login", async ({
    page,
  }) => {
    await page.goto("/admin/brands");

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("button", { name: "Login" })).toBeVisible();
  });

  test("authenticated /admin/brands renders without redirect", async ({
    browser,
  }) => {
    const cookies = await signInAsAdmin();
    const context = await browser.newContext();
    await applySessionCookies(context, cookies);

    const page = await context.newPage();
    await page.goto("/admin/brands");

    await expect(page).toHaveURL(/\/admin\/brands$/);
    await expect(page.getByRole("heading", { name: "Brands" })).toBeVisible();

    await context.close();
  });
});
