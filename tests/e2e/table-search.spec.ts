import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { seedBrand, seedCampaign, seedPayoutScenario } from "../helpers/seed";
import { filterByName, searchInput } from "../helpers/ui";

async function searchBeforeScriptsRun(
  page: Page,
  type: () => Promise<void>,
  afterLoad?: () => Promise<void>,
  url = "/admin/campaigns",
) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/_next/**/*.js*", async (route) => {
    await gate;
    await route.continue();
  });
  const navigation = page.goto(url);
  await type();
  release();
  await navigation;
  await afterLoad?.();
}

async function seedTwoCampaigns() {
  const brand = await seedBrand();
  return Promise.all([
    seedCampaign(brand.brandId, []),
    seedCampaign(brand.brandId, []),
  ]);
}

function campaignRow(page: Page, name: string) {
  return page.getByRole("main").getByRole("row").filter({ hasText: name });
}

for (const saved of [false, true]) {
  test(`keeps a search typed before the page is ready, ${saved ? "over a saved search" : "with no saved search"}`, async ({
    page,
  }) => {
    const [earlier, wanted] = await seedTwoCampaigns();
    if (saved) {
      await page.goto("/admin/campaigns");
      await filterByName(page, earlier.name);
    }

    await searchBeforeScriptsRun(page, () =>
      searchInput(page).fill(wanted.name),
    );

    await expect(campaignRow(page, wanted.name)).toBeVisible();
    await expect(campaignRow(page, earlier.name)).toBeHidden();
    await expect(searchInput(page)).toHaveValue(wanted.name);
  });
}

test("replaces the saved search when typing into a box focused before the page is ready", async ({
  page,
}) => {
  const [earlier, wanted] = await seedTwoCampaigns();
  await page.goto("/admin/campaigns");
  await filterByName(page, earlier.name);

  await searchBeforeScriptsRun(
    page,
    () => searchInput(page).focus(),
    () => page.keyboard.type(wanted.name),
  );

  await expect(searchInput(page)).toHaveValue(wanted.name);
  await expect(campaignRow(page, wanted.name)).toBeVisible();
});

test("keeps the saved search when the box is only focused before the page is ready", async ({
  page,
}) => {
  const [earlier, other] = await seedTwoCampaigns();
  await page.goto("/admin/campaigns");
  await filterByName(page, earlier.name);

  await searchBeforeScriptsRun(page, () => searchInput(page).focus());
  await page.keyboard.press("Enter");
  await page.reload();

  await expect(searchInput(page)).toHaveValue(earlier.name);
  await expect(campaignRow(page, other.name)).toBeHidden();
});

test("keeps the page number when the box is only focused before the page is ready", async ({
  page,
  stripe,
}) => {
  await seedPayoutScenario(stripe);
  await seedPayoutScenario(stripe);

  await searchBeforeScriptsRun(
    page,
    () => searchInput(page).focus(),
    () => page.keyboard.press("Enter"),
    "/admin/invoices?perPage=1&page=2",
  );

  await expect(page).toHaveURL(/\/admin\/invoices\?perPage=1&page=2$/);
});
