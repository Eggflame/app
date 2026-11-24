import { expect, test } from "../fixtures";
import { brandUserContext, seedBrandPortal } from "../helpers/brand-app";
import { waitForHydration } from "../helpers/ui";

test.describe("brand app access", () => {
  test("a brand user gets 404 on admin, creator and another brand's campaign", async ({
    browser,
  }) => {
    const portal = await seedBrandPortal();
    const otherBrand = await seedBrandPortal();
    const context = await brandUserContext(browser, portal.user.email);
    const page = await context.newPage();

    for (const path of [
      "/admin",
      "/creator",
      `/brand/campaigns/${otherBrand.campaignId}`,
    ]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
    }

    const own = await page.goto(`/brand/campaigns/${portal.campaignId}`);
    expect(own?.status()).toBe(200);
    await waitForHydration(page);
    await expect(
      page
        .getByRole("main")
        .getByRole("heading", { level: 1, name: portal.campaignName }),
    ).toBeVisible();

    await context.close();
  });

  test("a brand user at / lands on /brand", async ({ browser }) => {
    const portal = await seedBrandPortal();
    const context = await brandUserContext(browser, portal.user.email);
    const page = await context.newPage();

    await page.goto("/");
    await expect(page).toHaveURL(/\/brand$/);

    await context.close();
  });

  test("an admin gets 404 on the brand app", async ({ page }) => {
    const response = await page.goto("/brand");
    expect(response?.status()).toBe(404);
  });
});
