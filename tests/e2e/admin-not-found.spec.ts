import { expect, test } from "../fixtures";
import { seedBrand, seedCampaign } from "../helpers/seed";

const MISSING = "ffffffffffffffffffffffff";

const lists = [
  ["brands", "Brand not found", "Back to brands"],
  ["creators", "Creator not found", "Back to creators"],
  ["campaigns", "Campaign not found", "Back to campaigns"],
  ["invoices", "Invoice not found", "Back to invoices"],
  ["payouts", "Payout not found", "Back to payouts"],
] as const;

for (const [segment, title, back] of lists) {
  for (const id of [MISSING, "not-an-id"]) {
    test(`/admin/${segment}/${id} answers 404 inside the admin layout`, async ({
      page,
    }) => {
      const response = await page.goto(`/admin/${segment}/${id}`);
      expect(response?.status()).toBe(404);

      const main = page.getByRole("main");
      await expect(main.getByText(title)).toBeVisible();
      await expect(main.getByText("Not found", { exact: true })).toBeVisible();
      await main.getByRole("link", { name: back }).click();
      await expect(page).toHaveURL(new RegExp(`/admin/${segment}$`));
    });
  }
}

for (const id of [MISSING, "not-an-id"]) {
  test(`a deliverable ${id} answers 404 with a link to its campaign`, async ({
    page,
  }) => {
    const { brandId } = await seedBrand();
    const { campaignId } = await seedCampaign(brandId, []);
    const response = await page.goto(
      `/admin/campaigns/${campaignId}/deliverables/${id}`,
    );
    expect(response?.status()).toBe(404);

    const main = page.getByRole("main");
    await expect(main.getByText("Deliverable not found")).toBeVisible();
    await main.getByRole("link", { name: "Back to campaign" }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/campaigns/${campaignId}$`));
  });
}

const crumbCases = [
  ["a missing campaign's deliverables", MISSING, "", ["Not found"]],
  [
    "a missing campaign's deliverable",
    MISSING,
    "/eeeeeeeeeeeeeeeeeeeeeeee",
    ["Not found", "Deliverable"],
  ],
  [
    "a missing deliverable",
    null,
    "/eeeeeeeeeeeeeeeeeeeeeeee",
    ["Campaign", "Not found"],
  ],
] as const;

for (const [name, missingCampaign, rest, crumbs] of crumbCases) {
  test(`the breadcrumb of ${name} says what is missing`, async ({ page }) => {
    let campaignId: string | null = missingCampaign;
    if (!campaignId) {
      const { brandId } = await seedBrand();
      ({ campaignId } = await seedCampaign(brandId, []));
    }
    const response = await page.goto(
      `/admin/campaigns/${campaignId}/deliverables${rest}`,
    );
    expect(response?.status()).toBe(404);

    await expect(
      page
        .getByRole("navigation", { name: "breadcrumb" })
        .getByRole("listitem")
        .filter({ hasNot: page.locator("svg") }),
    ).toHaveText(["Home", "Campaigns", ...crumbs]);
  });
}
