import type { Locator } from "@playwright/test";
import { expect, test } from "../fixtures";

const DESTINATIONS: [string, string][] = [
  ["Home", "/admin"],
  ["Campaigns", "/admin/campaigns"],
  ["Brands", "/admin/brands"],
  ["Creators", "/admin/creators"],
  ["Invoices", "/admin/invoices"],
  ["Payouts", "/admin/payouts"],
];

async function expectOnlyActive(menu: Locator, name: string) {
  const active = menu.locator('a[data-active="true"]');
  await expect(active).toHaveCount(1);
  await expect(active).toHaveAccessibleName(name);
}

test("the collapsed sidebar reaches every admin list by keyboard and shows the current page", async ({
  page,
}) => {
  await page.goto("/admin/brands");
  await page.keyboard.press("ControlOrMeta+b");
  const sidebar = page.locator('[data-slot="sidebar"]').first();
  await expect(sidebar).toHaveAttribute("data-state", "collapsed");
  const menu = sidebar.getByRole("navigation", { name: "Main" });
  await expect(menu.getByRole("list")).toHaveCount(3);
  await expect(
    menu.getByRole("list", { name: "Work" }).getByRole("link"),
  ).toHaveText(["Campaigns", "Brands", "Creators"]);
  await expect(
    menu.getByRole("list", { name: "Money" }).getByRole("link"),
  ).toHaveText(["Invoices", "Payouts"]);
  await expect(menu.getByText("Work", { exact: true })).toBeHidden();

  for (const [name, href] of DESTINATIONS) {
    const link = menu.getByRole("link", { name });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", href);
  }
  await expectOnlyActive(menu, "Brands");

  await menu.getByRole("link", { name: "Creators" }).hover();
  await expect(page.getByRole("tooltip", { name: "Creators" })).toBeVisible();

  await menu.getByRole("link", { name: "Home" }).focus();
  for (const [name] of DESTINATIONS.slice(1)) {
    await page.keyboard.press("Tab");
    await expect(menu.getByRole("link", { name })).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/admin\/payouts$/);
  await expectOnlyActive(menu, "Payouts");
});

test("the expanded sidebar shows the group titles and skips them on Tab", async ({
  page,
}) => {
  await page.goto("/admin");
  const sidebar = page.locator('[data-slot="sidebar"]').first();
  await expect(sidebar).toHaveAttribute("data-state", "expanded");
  const menu = sidebar.getByRole("navigation", { name: "Main" });
  for (const title of ["Work", "Money"]) {
    await expect(menu.getByText(title, { exact: true })).toBeVisible();
  }

  await menu.getByRole("link", { name: "Home" }).focus();
  await page.keyboard.press("Tab");
  await expect(menu.getByRole("link", { name: "Campaigns" })).toBeFocused();
});

test("the mobile drawer hides the group titles and reaches every link", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Toggle Sidebar" }).click();
  const menu = page
    .getByRole("dialog")
    .getByRole("navigation", { name: "Main" });
  for (const title of ["Work", "Money"]) {
    const label = menu.getByText(title, { exact: true });
    await expect(label).toHaveCount(1);
    await expect(label).toBeHidden();
  }

  await menu.getByRole("link", { name: "Home" }).focus();
  for (const [name] of DESTINATIONS.slice(1)) {
    await page.keyboard.press("Tab");
    await expect(menu.getByRole("link", { name })).toBeFocused();
    await expect(menu.getByRole("link", { name })).toBeInViewport();
  }
});
