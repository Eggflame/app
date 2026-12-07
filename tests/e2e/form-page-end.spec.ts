import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import {
  seedBrand,
  seedCampaign,
  seedCreator,
  seedCreatorWithVerifiedConnect,
} from "../helpers/seed";
import { selectComboboxOption } from "../helpers/ui";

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
        return Math.abs(
          Math.round(document.documentElement.scrollHeight - barEnd - padding),
        );
      }),
    )
    .toBeLessThanOrEqual(1);
  await expectControlsInsideActionBar(page);
}

async function expectControlsInsideActionBar(page: Page): Promise<void> {
  const bar = page.locator('[data-variant="save"]');
  const barBox = await bar.boundingBox();
  const barStart = barBox?.x ?? 0;
  const barEnd = barStart + (barBox?.width ?? 0);
  const controls = bar.getByRole("button").or(bar.getByRole("switch"));
  for (const control of await controls.all()) {
    await expect(control).toBeInViewport({ ratio: 1 });
    const box = await control.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(barStart - 1);
    expect(box && box.x + box.width).toBeLessThanOrEqual(barEnd + 1);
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

test.describe("new campaign action bar while saving, phone", () => {
  test("keeps its controls inside", async ({ page, stripe }) => {
    const brand = await seedBrand({
      stripeCustomerId: await stripe.seedCustomer(),
    });
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    await page.goto("/admin/campaigns/new");
    await page.getByLabel("Campaign name").fill("Pending campaign");
    await selectComboboxOption(
      page,
      "Select a brand…",
      brand.name,
      new RegExp(brand.name),
    );
    await page.getByRole("button", { name: "Add line" }).click();
    await selectComboboxOption(
      page,
      "Select creator",
      creator.name,
      new RegExp(creator.name),
    );
    await page.getByPlaceholder("e.g. YouTube integration").fill("Launch reel");
    await page.getByRole("textbox", { name: "Amount, line 1" }).fill("100");
    await page.getByRole("switch", { name: "Activate on save" }).click();

    await page.setViewportSize({ width: 375, height: 667 });
    await page.route("**/admin/campaigns/new", (route) =>
      route.request().method() === "POST" ? undefined : route.fallback(),
    );
    const submit = page.getByRole("button", { name: "Create campaign" });
    await submit.click();
    await expect(submit).toBeDisabled();
    await expect(submit.locator(".animate-spin")).toBeVisible();

    await expectControlsInsideActionBar(page);
  });
});
