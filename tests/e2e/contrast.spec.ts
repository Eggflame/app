import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "../fixtures";
import { seedBrand, seedCampaign } from "../helpers/seed";
import { filterByName } from "../helpers/ui";

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`text contrast in ${colorScheme}`, () => {
    test.use({ colorScheme });

    test("Home, Campaigns and Legal entity meet WCAG AA", async ({ page }) => {
      const brand = await seedBrand();
      const campaign = await seedCampaign(brand.brandId, []);

      await page.goto("/admin");
      await expect(page.locator("html")).toHaveClass(
        new RegExp(`\\b${colorScheme}\\b`),
      );
      await expectNoContrastIssues(page);

      await page.goto("/admin/campaigns");
      await filterByName(page, campaign.name);
      await expectNoContrastIssues(page);

      await page.goto("/admin/settings/legal-entity");
      await expectNoContrastIssues(page);
    });
  });
}

async function expectNoContrastIssues(page: import("@playwright/test").Page) {
  const { violations } = await new AxeBuilder({ page })
    .withRules(["color-contrast"])
    .analyze();
  expect(
    violations.flatMap((violation) =>
      violation.nodes.map(
        (node) => `${page.url()} ${node.html} ${node.failureSummary}`,
      ),
    ),
  ).toEqual([]);
}
