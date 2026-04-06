import { expect, test } from "../fixtures";

test.describe("CSV export", () => {
  test("can export campaigns CSV", async ({ adminPage }) => {
    await adminPage.goto("/admin/campaigns");
    await expect(adminPage.locator("h1")).toContainText("Campaigns");

    const downloadPromise = adminPage.waitForEvent("download");
    await adminPage.getByRole("button", { name: /export csv/i }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/^campaigns-.*\.csv$/);
  });

  test("can export brands CSV", async ({ adminPage }) => {
    await adminPage.goto("/admin/brands");
    await expect(adminPage.locator("h1")).toContainText("Brands");

    const downloadPromise = adminPage.waitForEvent("download");
    await adminPage.getByRole("button", { name: /export csv/i }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/^brands-.*\.csv$/);
  });

  test("can export creators CSV", async ({ adminPage }) => {
    await adminPage.goto("/admin/creators");
    await expect(adminPage.locator("h1")).toContainText("Creators");

    const downloadPromise = adminPage.waitForEvent("download");
    await adminPage.getByRole("button", { name: /export csv/i }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/^creators-.*\.csv$/);
  });

  test("can export users CSV", async ({ adminPage }) => {
    await adminPage.goto("/admin/users");
    await expect(adminPage.locator("h1")).toContainText("Users");

    const downloadPromise = adminPage.waitForEvent("download");
    await adminPage.getByRole("button", { name: /export csv/i }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/^users-.*\.csv$/);
  });

  test("can export payouts CSV", async ({ adminPage }) => {
    await adminPage.goto("/admin/payouts");
    await expect(adminPage.locator("h1")).toContainText("Payouts");

    const downloadPromise = adminPage.waitForEvent("download");
    await adminPage.getByRole("button", { name: /export csv/i }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/^payouts-.*\.csv$/);
  });
});
