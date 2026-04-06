import { expect, test } from "../fixtures";

test.describe("Admin campaigns", () => {
  test("campaigns page loads", async ({ adminPage }) => {
    await adminPage.goto("/admin/campaigns");

    await expect(adminPage.locator("h1")).toContainText("Campaigns");
  });

  test("can navigate to create campaign page", async ({ adminPage }) => {
    await adminPage.goto("/admin/campaigns");

    // Find and click the "Add" link (rendered as <Link> via asChild)
    await adminPage.getByRole("link", { name: /add campaign/i }).click();

    await expect(adminPage).toHaveURL(/\/admin\/campaigns\/new/);
    await expect(adminPage.locator("h1")).toContainText("Create Campaign");
  });

  test("can create a new campaign", async ({ adminPage }) => {
    await adminPage.goto("/admin/campaigns/new");

    // Interact with all Select components first to avoid re-renders
    // resetting text input values in react-hook-form Controllers

    // Select brand
    const brandCombobox = adminPage
      .locator('[data-slot="field"]')
      .filter({ hasText: "Brand" })
      .getByRole("combobox")
      .first();
    await brandCombobox.click();
    await adminPage
      .getByRole("option", { name: /test brand/i })
      .first()
      .click();

    // Set status to Draft
    const statusCombobox = adminPage
      .locator('[data-slot="field"]')
      .filter({ hasText: "Status" })
      .getByRole("combobox")
      .first();
    await statusCombobox.click();
    await adminPage.getByRole("option", { name: "Draft" }).first().click();

    // Now fill text inputs (after all Select interactions)
    const nameInput = adminPage.locator('input[name="name"]');
    await nameInput.fill("E2E Test Campaign");

    const briefInput = adminPage.locator(
      'textarea[name="brief"], input[name="brief"]',
    );
    if (await briefInput.isVisible()) {
      await briefInput.fill("This is a test campaign created by E2E tests");
    }

    // Fill budget
    const budgetField = adminPage
      .locator('[data-slot="field"]')
      .filter({ hasText: "Budget" });
    await budgetField.locator('input[type="number"]').fill("5000");

    // Fill start date
    const startDateField = adminPage
      .locator('[data-slot="field"]')
      .filter({ hasText: "Start Date" });
    await startDateField.locator('input[type="date"]').fill("2026-04-01");

    // Fill end date
    const endDateField = adminPage
      .locator('[data-slot="field"]')
      .filter({ hasText: "End Date" });
    await endDateField.locator('input[type="date"]').fill("2026-06-30");

    // Submit the form
    await adminPage.locator('button[type="submit"]').click();

    // Should redirect to campaigns list or show success
    await expect(
      adminPage
        .locator('[data-sonner-toast][data-type="success"]')
        .or(adminPage.locator("h1").getByText("Campaigns"))
        .first(),
    ).toBeVisible();
  });

  test("campaign appears in the list after creation", async ({ adminPage }) => {
    await adminPage.goto("/admin/campaigns");

    // The campaign we created should be visible
    await expect(adminPage.getByText("E2E Test Campaign")).toBeVisible();
  });
});

test.describe("Campaign status transitions via API", () => {
  let campaignId: string;

  test("create a draft campaign", async ({ request, seedData }) => {
    const response = await request.post("/api/campaigns", {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
        "Content-Type": "application/json",
      },
      data: {
        name: "Status Transition Test",
        status: "draft",
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.status).toBe("draft");
    campaignId = body.id;
  });

  test("can transition draft to active", async ({ adminPage }) => {
    test.skip(!campaignId, "No campaign created");

    await adminPage.goto(`/admin/campaigns/${campaignId}`);

    // Find and click the status transition button
    const activateButton = adminPage.getByRole("button", {
      name: /active|activate/i,
    });
    if (await activateButton.isVisible()) {
      await activateButton.click();
      // Verify the status changed
      await expect(adminPage.getByText("active")).toBeVisible();
    }
  });
});
