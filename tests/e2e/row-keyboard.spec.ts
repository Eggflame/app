import { expect, test } from "../fixtures";
import { seedBrand, seedCampaign } from "../helpers/seed";
import { filterByName, searchInput } from "../helpers/ui";

test("opens a campaign from the list with the keyboard only", async ({
  page,
}) => {
  const brand = await seedBrand();
  const campaign = await seedCampaign(brand.brandId, []);

  await page.goto("/admin/campaigns");
  const row = await filterByName(page, campaign.name);
  const menu = row.getByRole("button", {
    name: `Actions for ${campaign.name}`,
  });
  await expect(menu).toBeVisible();

  await searchInput(page).focus();
  const rowIsFocused = () =>
    row.evaluate((element) => element === document.activeElement);
  for (let stops = 0; stops < 40 && !(await rowIsFocused()); stops++) {
    await page.keyboard.press("Tab");
  }
  await expect(row).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(menu).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/campaigns\?name=[^/]*$/);
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(row).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/admin/campaigns/${campaign.campaignId}`);
});
