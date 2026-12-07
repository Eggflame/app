import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { seedBrand, seedCampaign, seedCreator } from "../helpers/seed";

const VIEWPORTS = [
  { width: 1440, height: 500 },
  { width: 375, height: 667 },
];

async function expectPageEndsAtActionBar(page: Page): Promise<void> {
  const bar = page.locator('[data-variant="save"]');
  await expect(bar).toBeVisible();
  await expect
    .poll(() =>
      bar.evaluate((el) => {
        window.scrollTo(0, document.documentElement.scrollHeight);
        const main = document.getElementById("main-content") as HTMLElement;
        const padding = Number.parseFloat(getComputedStyle(main).paddingBottom);
        const barEnd = el.getBoundingClientRect().bottom + window.scrollY;
        return Math.round(
          document.documentElement.scrollHeight - barEnd - padding,
        );
      }),
    )
    .toBeLessThanOrEqual(1);
  const barBox = await bar.boundingBox();
  for (const button of await bar.getByRole("button").all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
    const box = await button.boundingBox();
    expect(box && box.x + box.width).toBeLessThanOrEqual(
      (barBox?.x ?? 0) + (barBox?.width ?? 0) + 1,
    );
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`form pages end at the action bar, ${viewport.width} px`, () => {
    test.use({ viewport });

    test("new campaign", async ({ page }) => {
      await page.goto("/admin/campaigns/new");
      await expectPageEndsAtActionBar(page);
    });

    test("new brand", async ({ page }) => {
      await page.goto("/admin/brands/new");
      await expectPageEndsAtActionBar(page);
    });

    test("edit campaign", async ({ page }) => {
      const brand = await seedBrand();
      const creator = await seedCreator();
      const campaign = await seedCampaign(brand.brandId, [
        { creatorId: creator.creatorId },
      ]);
      await page.goto(`/admin/campaigns/${campaign.campaignId}`);
      await page
        .getByRole("textbox", { name: "Campaign name" })
        .fill("Renamed campaign");
      await expectPageEndsAtActionBar(page);
    });
  });
}
