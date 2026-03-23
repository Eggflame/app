import path from "node:path";
import { expect, test as setup } from "@playwright/test";

const users = [
  {
    email: "admin@test.com",
    password: "Test123!",
    storageState: path.join(__dirname, ".auth", "admin.json"),
    expectedPath: "/admin",
  },
  {
    email: "brand@test.com",
    password: "Test123!",
    storageState: path.join(__dirname, ".auth", "brand.json"),
    expectedPath: "/",
  },
  {
    email: "creator@test.com",
    password: "Test123!",
    storageState: path.join(__dirname, ".auth", "creator.json"),
    expectedPath: "/",
  },
  {
    email: "onboarding-brand@test.com",
    password: "Test123!",
    storageState: path.join(__dirname, ".auth", "onboarding-brand.json"),
    expectedPath: "/onboarding",
  },
  {
    email: "onboarding-creator@test.com",
    password: "Test123!",
    storageState: path.join(__dirname, ".auth", "onboarding-creator.json"),
    expectedPath: "/onboarding",
  },
];

for (const user of users) {
  setup(`authenticate as ${user.email}`, async ({ page }) => {
    await page.goto("/login");
    await page.locator("#email").fill(user.email);
    await page.locator("#password").fill(user.password);
    await page.locator('button[type="submit"]').click();

    // Wait for navigation away from login
    await expect(page).not.toHaveURL(/\/login/);

    await page.context().storageState({ path: user.storageState });
  });
}
