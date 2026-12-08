import { expect, test } from "../fixtures";
import { BRAND_USER_PASSWORD, seedBrandPortal } from "../helpers/brand-app";
import { waitForHydration } from "../helpers/ui";
import { CONTEXT_OPTIONS } from "../setup/sandbox";

test.describe("brand sign-in", () => {
  test("a brand user signs in and sees Home with the active campaign", async ({
    browser,
  }) => {
    const portal = await seedBrandPortal();
    const context = await browser.newContext(CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto("/login");
    await waitForHydration(page);
    await page.getByLabel("Email").fill(portal.user.email);
    await page
      .getByLabel("Password", { exact: true })
      .fill(BRAND_USER_PASSWORD);
    await page.getByRole("button", { name: "Login" }).click();

    await expect(page).toHaveURL(/\/brand$/, { timeout: 15_000 });
    await waitForHydration(page);
    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { level: 1, name: /, Robin$/ }),
    ).toBeVisible();
    await expect(main.getByText("1 campaign is running.")).toBeVisible();
    await expect(main.getByText(portal.campaignName)).toBeVisible();
    await expect(main.getByText(/Target go-live/)).toBeVisible();

    await context.close();
  });
});
