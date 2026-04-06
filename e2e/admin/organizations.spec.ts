import { expect, test } from "../fixtures";

test.describe("Admin organizations", () => {
  test("brands page loads", async ({ adminPage }) => {
    await adminPage.goto("/admin/brands");
    await expect(adminPage.locator("h1")).toContainText("Brands");
  });

  test("creators page loads", async ({ adminPage }) => {
    await adminPage.goto("/admin/creators");
    await expect(adminPage.locator("h1")).toContainText("Creators");
  });

  test("brands table shows seeded brand", async ({ adminPage }) => {
    await adminPage.goto("/admin/brands");
    await expect(adminPage.getByText("Test Brand")).toBeVisible();
  });

  test("creators table shows seeded creator", async ({ adminPage }) => {
    await adminPage.goto("/admin/creators");
    await expect(adminPage.getByText("Test Creator")).toBeVisible();
  });

  test("can navigate to brand detail page", async ({ adminPage }) => {
    await adminPage.goto("/admin/brands");
    await adminPage.getByText("Test Brand").click();
    await expect(adminPage).toHaveURL(/\/admin\/brands\//);
  });

  test("can navigate to creator detail page", async ({ adminPage }) => {
    await adminPage.goto("/admin/creators");
    await adminPage.getByText("Test Creator").click();
    await expect(adminPage).toHaveURL(/\/admin\/creators\//);
  });
});
