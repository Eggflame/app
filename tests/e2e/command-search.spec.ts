import { expect, test } from "../fixtures";
import { seedBrand, seedCampaign, uniqueSuffix } from "../helpers/seed";
import { waitForHydration } from "../helpers/ui";

test("command search finds a brand and its campaigns by name", async ({
  page,
}) => {
  const word = `Zephyr${uniqueSuffix().replace(/\D/g, "")}`;
  const brand = await seedBrand({ name: `${word} Labs` });
  const campaign = await seedCampaign(brand.brandId, [], {
    name: `${word} spring launch`,
  });

  await page.goto("/admin");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Search…" }).click();
  const input = page.getByPlaceholder("Search records or go to a page…");
  await input.fill(word.toLowerCase());

  const dialog = page.getByRole("dialog");
  const brandHit = dialog.getByRole("option", {
    name: `${word} Labs`,
    exact: true,
  });
  const campaignHit = dialog.getByRole("option", {
    name: `${word} spring launch ${word} Labs`,
    exact: true,
  });
  await expect(brandHit).toBeVisible();
  await expect(campaignHit).toBeVisible();
  await expect(dialog.getByRole("group", { name: "Brands" })).toContainText(
    `${word} Labs`,
  );
  await expect(dialog.getByRole("group", { name: "Campaigns" })).toContainText(
    `${word} spring launch`,
  );

  await input.press("ArrowDown");
  await expect(campaignHit).toHaveAttribute("aria-selected", "true");
  await input.press("Enter");
  await expect(page).toHaveURL(`/admin/campaigns/${campaign.campaignId}`);
  await expect(dialog).toHaveCount(0);

  await page.keyboard.press("ControlOrMeta+k");
  await expect(input).toHaveValue("");
  await input.fill(word);
  await expect(brandHit).toBeVisible();
  await input.pressSequentially(" labs");
  await expect(dialog.getByText("Searching…")).toHaveCount(0);
  await expect(campaignHit).toHaveCount(0);
  await expect(brandHit).toBeVisible();
  await input.press("Enter");
  await expect(page).toHaveURL(`/admin/brands/${brand.organizationId}`);
});
