import { expect, test } from "../fixtures";

test.describe("Admin user management", () => {
  test("users table loads with seeded users", async ({ adminPage }) => {
    await adminPage.goto("/admin/users");

    await expect(adminPage.locator("h1")).toContainText("Users");

    // Check seeded users appear in the table (scope to main to avoid sidebar matches)
    const main = adminPage.locator("main");
    await expect(main.getByText("admin@test.com")).toBeVisible();
    await expect(main.getByText("brand@test.com")).toBeVisible();
    await expect(main.getByText("creator@test.com")).toBeVisible();
  });

  test("can navigate to user detail page", async ({ adminPage }) => {
    await adminPage.goto("/admin/users");

    // Click on the admin user row link (scope to main to avoid sidebar match)
    await adminPage.locator("main").getByText("admin@test.com").click();

    // Should navigate to user detail page
    await expect(adminPage).toHaveURL(/\/admin\/users\/.+/);
    await expect(
      adminPage.getByRole("heading", { name: "Admin User" }),
    ).toBeVisible();
  });

  test("can edit user name", async ({ adminPage }) => {
    await adminPage.goto("/admin/users");
    await adminPage.getByText("brand@test.com").click();

    await expect(adminPage).toHaveURL(/\/admin\/users\/.+/);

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
    await adminPage.getByText("brand@test.com").click();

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
