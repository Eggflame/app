import { expect, test } from "../fixtures";

test.describe("Admin user management", () => {
  test("users table loads with seeded users", async ({ adminPage }) => {
    await adminPage.goto("/admin/users");

    await expect(adminPage.locator("h1")).toContainText("Users");

    // Check seeded users appear in the table (scope to main to avoid sidebar matches)
    const main = adminPage.locator("main");
    await expect(main.getByText("admin@test.com")).toBeVisible();
    await expect(
      main.getByText("brand@test.com", { exact: true }),
    ).toBeVisible();
    await expect(
      main.getByText("creator@test.com", { exact: true }),
    ).toBeVisible();
  });

  test("can navigate to user detail page", async ({ adminPage }) => {
    await adminPage.goto("/admin/users");

    // Wait for the table row to be visible before clicking
    const emailCell = adminPage.locator("main").getByText("admin@test.com");
    await emailCell.waitFor({ state: "visible" });
    await emailCell.click();

    // Wait for client-side navigation with generous timeout for CI
    await adminPage.waitForURL(/\/admin\/users\/.+/, { timeout: 15_000 });
    await expect(
      adminPage.getByRole("heading", { name: "Admin User" }),
    ).toBeVisible();
  });

  test("can edit user name", async ({ adminPage }) => {
    await adminPage.goto("/admin/users");
    await adminPage
      .locator("main")
      .getByText("brand@test.com", { exact: true })
      .click();

    await adminPage.waitForURL(/\/admin\/users\/.+/, { timeout: 15_000 });

    // The profile tab should be active by default with the edit form
    const nameInput = adminPage.locator('input[name="name"]');
    await expect(nameInput).toBeVisible();

    await nameInput.clear();
    await nameInput.fill("Updated Brand User");
    await adminPage.locator('button[type="submit"]').click();

    // Wait for success indication
    await expect(
      adminPage.locator('[data-sonner-toast][data-type="success"]'),
    ).toBeVisible();
  });

  test("can view user organizations tab", async ({ adminPage }) => {
    await adminPage.goto("/admin/users");
    await adminPage
      .locator("main")
      .getByText("brand@test.com", { exact: true })
      .click();

    // Click on Organizations tab
    await adminPage.getByRole("tab", { name: "Organizations" }).click();

    await expect(adminPage.getByText("Test Brand")).toBeVisible();
  });

  test("can view user sessions tab", async ({ adminPage }) => {
    await adminPage.goto("/admin/users");
    await adminPage.locator("main").getByText("admin@test.com").click();

    // Click on Sessions tab
    await adminPage.getByRole("tab", { name: /Sessions/ }).click();

    await expect(
      adminPage.getByText("Active Sessions", { exact: true }),
    ).toBeVisible();
  });
});
