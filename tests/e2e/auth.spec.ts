import { expect, test } from "@playwright/test";
import { gotoHydrated } from "../helpers/ui";
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../setup/sandbox";

test.describe("login form", () => {
  test("renders email and password fields", async ({ page }) => {
    await gotoHydrated(page, "/login");

    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Login" })).toBeVisible();
  });

  test("rejects a wrong password", async ({ page }) => {
    await gotoHydrated(page, "/login");

    await page.getByLabel("Email").fill(ADMIN_EMAIL);
    await page.getByLabel("Password", { exact: true }).fill("WrongPassword1!");
    await page.getByRole("button", { name: "Login" }).click();

    await expect(page.getByText("Invalid email or password")).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("logs in with the seeded credentials", async ({ page }) => {
    await gotoHydrated(page, "/login");

    await page.getByLabel("Email").fill(ADMIN_EMAIL);
    await page.getByLabel("Password", { exact: true }).fill(ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Login" }).click();

    // The form pushes to "/", which forwards admins to /admin.
    await expect(page).toHaveURL(/\/admin$/);
    await expect(
      page.getByRole("heading", { name: /your queue/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /^balance$/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /notifications/i }),
    ).not.toBeVisible();

    await gotoHydrated(page, "/admin/brands");
    await expect(page.getByRole("heading", { name: "Brands" })).toBeVisible();
  });
});
