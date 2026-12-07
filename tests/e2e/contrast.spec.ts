import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "../fixtures";
import {
  seedBrand,
  seedCampaign,
  seedCreator,
  uniqueSuffix,
} from "../helpers/seed";
import { filterByName, selectComboboxOption } from "../helpers/ui";

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`text contrast in ${colorScheme}`, () => {
    test.use({ colorScheme });

    test("Home, Campaigns, a form and Legal entity meet WCAG AA", async ({
      page,
    }) => {
      const tag = `Contrast ${uniqueSuffix()}`;
      const brand = await seedBrand();
      const creators = await Promise.all(
        ["Ann", "Bo", "Cy", "Di"].map((name) => seedCreator({ name })),
      );
      await seedCampaign(brand.brandId, [], { name: `${tag} empty` });
      await seedCampaign(
        brand.brandId,
        creators.map((creator) => ({ creatorId: creator.creatorId })),
        { name: `${tag} crew` },
      );

      await page.goto("/admin");
      await expect(page.locator("html")).toHaveClass(
        new RegExp(`\\b${colorScheme}\\b`),
      );
      await expectNoContrastIssues(page);

      await page.goto("/admin/campaigns");
      await filterByName(page, tag);
      await expect(page.getByText("€0.00")).toBeVisible();
      await expect(page.getByText("+1")).toBeVisible();
      await expectNoContrastIssues(page);

      await page.goto("/admin/campaigns/new");
      await selectComboboxOption(
        page,
        "Select a brand…",
        brand.name,
        new RegExp(brand.name),
      );
      await page.getByRole("button", { name: "Add line" }).click();
      await expect(
        page.getByText("What is this campaign about?"),
      ).toBeVisible();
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
  expect
    .soft(
      violations.flatMap((violation) =>
        violation.nodes.map(
          (node) => `${page.url()} ${node.html} ${node.failureSummary}`,
        ),
      ),
    )
    .toEqual([]);
}
