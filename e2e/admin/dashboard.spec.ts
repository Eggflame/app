import { expect, test } from "../fixtures";

test.describe("Admin dashboard", () => {
  test("displays stat cards", async ({ adminPage }) => {
    await adminPage.goto("/admin");

    await expect(adminPage.locator("h1")).toContainText("Dashboard");

    // Check all 6 stat cards are visible
    for (const title of [
      "Users",
      "Brands",
      "Creators",
      "Campaigns",
      "Deliverables",
      "Active Sessions",
    ]) {
      await expect(adminPage.getByText(title).first()).toBeVisible();
    }
  });

  test("displays recent users widget", async ({ adminPage }) => {
    await adminPage.goto("/admin");

    await expect(adminPage.getByText("Recent Users")).toBeVisible();
    // Seeded users should appear
    await expect(
      adminPage.locator("main").getByText("admin@test.com"),
    ).toBeVisible();
  });

  test("displays recent campaigns widget", async ({ adminPage }) => {
    await adminPage.goto("/admin");

    await expect(adminPage.getByText("Recent Campaigns")).toBeVisible();
  });
});
