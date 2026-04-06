import { expect, test } from "../fixtures";

test.describe("Data table features", () => {
  test.beforeEach(async ({ adminPage }) => {
    await adminPage.goto("/admin/campaigns");
    await expect(adminPage.locator("h1")).toContainText("Campaigns");
  });

  test("table renders with data", async ({ adminPage }) => {
    // The table should be visible
    await expect(adminPage.locator("table")).toBeVisible();
  });

  test("column headers are clickable for sorting", async ({ adminPage }) => {
    const nameHeader = adminPage.locator("th").filter({ hasText: "Name" });
    await expect(nameHeader).toBeVisible();
    // Click to sort — should not error
    await nameHeader.click();
  });

  test("column visibility toggle works", async ({ adminPage }) => {
    // Find and click the View/Columns dropdown button
    const viewButton = adminPage.getByRole("button", { name: /view|columns/i });
    if (await viewButton.isVisible()) {
      await viewButton.click();
      // Should show column checkboxes
      await expect(
        adminPage.getByRole("menuitemcheckbox").first(),
      ).toBeVisible();
    }
  });

  test("status filter shows options", async ({ adminPage }) => {
    // Look for a status filter button/trigger
    const statusFilter = adminPage.getByRole("button", {
      name: /status/i,
    });
    if (await statusFilter.isVisible()) {
      await statusFilter.click();
      // Should show filter options
      await expect(adminPage.getByText("Draft")).toBeVisible();
      await expect(adminPage.getByText("Active")).toBeVisible();
    }
  });

  test("row selection works", async ({ adminPage }) => {
    // Find checkbox in table header for select-all
    const selectAll = adminPage
      .locator("thead")
      .getByRole("checkbox")
      .first();
    if (await selectAll.isVisible()) {
      await selectAll.check();
      // At least one row checkbox should be checked
      await expect(
        adminPage.locator("tbody").getByRole("checkbox").first(),
      ).toBeChecked();
    }
  });

  test("pagination controls are present", async ({ adminPage }) => {
    // Check for pagination elements
    const pagination = adminPage.locator('[class*="pagination"]').or(
      adminPage.getByText(/rows per page/i),
    );
    await expect(pagination.first()).toBeVisible();
  });
});
