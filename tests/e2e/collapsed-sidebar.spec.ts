import { expect, test } from "../fixtures";

const DESTINATIONS = [
  "Home",
  "Campaigns",
  "Brands",
  "Creators",
  "Invoices",
  "Payouts",
];

test("the collapsed sidebar reaches every admin list by keyboard and shows the current page", async ({
  page,
}) => {
  await page.goto("/admin/brands");
  await page.keyboard.press("ControlOrMeta+b");
  const sidebar = page.locator('[data-slot="sidebar"]').first();
  await expect(sidebar).toHaveAttribute("data-state", "collapsed");

  for (const name of DESTINATIONS) {
    await expect(sidebar.getByRole("link", { name })).toBeVisible();
  }
  await expect(sidebar.getByRole("link", { name: "Brands" })).toHaveAttribute(
    "data-active",
    "true",
  );

  await sidebar.getByRole("link", { name: "Creators" }).focus();
  await page.keyboard.press("Tab");
  await expect(sidebar.getByRole("link", { name: "Invoices" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(sidebar.getByRole("link", { name: "Payouts" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/admin\/payouts$/);
  await expect(sidebar.getByRole("link", { name: "Payouts" })).toHaveAttribute(
    "data-active",
    "true",
  );
});
