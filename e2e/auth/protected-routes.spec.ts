import { expect, test } from "@playwright/test";

test.describe("Protected routes", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("unauthenticated user visiting /admin is redirected to /login", async ({
    page,
  }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);
  });

  test("unauthenticated user visiting dashboard is redirected to /login", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("Role-based access", () => {
  test("non-admin user visiting /admin gets 404", async ({ browser }) => {
    const context = await browser.newContext({
      storageState: "e2e/.auth/brand.json",
    });
    const page = await context.newPage();

    const response = await page.goto("/admin");
    expect(response?.status()).toBe(404);

    await context.close();
  });

  test("admin user can access /admin", async ({ browser }) => {
    const context = await browser.newContext({
      storageState: "e2e/.auth/admin.json",
    });
    const page = await context.newPage();

    await page.goto("/admin");
    await expect(page.locator("h1")).toContainText("Dashboard");

    await context.close();
  });
});
