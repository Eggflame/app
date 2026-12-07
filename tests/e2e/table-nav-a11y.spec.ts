import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedBrand, seedCampaign } from "../helpers/seed";
import { searchInput } from "../helpers/ui";
import { ADMIN_EMAIL } from "../setup/sandbox";

const UNREAD = "Table a11y unread";
const READ = "Table a11y read";

test.beforeAll(async () => {
  const admin = await prisma.user.findUniqueOrThrow({
    where: { email: ADMIN_EMAIL },
    select: { id: true },
  });
  await prisma.notification.createMany({
    data: [
      { userId: admin.id, type: "generic", title: UNREAD },
      { userId: admin.id, type: "generic", title: READ, readAt: new Date() },
    ],
  });
});

test.afterAll(async () => {
  await prisma.notification.deleteMany({
    where: { title: { in: [UNREAD, READ] } },
  });
});

test("keeps the status filter in the URL", async ({ page }) => {
  await page.goto("/admin/notifications");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^Status/ }).click();
  await page.getByRole("option", { name: "Unread" }).click();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL("/admin/notifications?status=unread");

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(main.getByText(UNREAD)).toBeVisible();
  await expect(main.getByText(READ)).toHaveCount(0);

  await main.getByRole("button", { name: "Reset filters" }).click();
  await main.getByRole("button", { name: /^Status/ }).click();
  await page.getByRole("option", { name: "Read", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL("/admin/notifications?status=read");

  await page.goto("/admin/notifications?status=unread");
  await expect(main.getByText(UNREAD)).toBeVisible();
  await expect(main.getByText(READ)).toHaveCount(0);
  await expect(page).toHaveURL("/admin/notifications?status=unread");

  await main.getByRole("button", { name: "Reset filters" }).click();
  await expect(page).toHaveURL("/admin/notifications");
  await expect(main.getByText(READ)).toBeVisible();
});

test("opens a row clicked as soon as the filter applies", async ({ page }) => {
  const brand = await seedBrand();
  const campaign = await seedCampaign(brand.brandId, []);
  await seedCampaign(brand.brandId, []);
  const detail = `/admin/campaigns/${campaign.campaignId}`;
  await page.route(`**${detail}*`, async (route) => {
    await new Promise((done) => setTimeout(done, 500));
    await route.continue();
  });
  await page.goto("/admin/campaigns");
  const rows = page.getByRole("main").locator("tbody");
  await expect(rows).toBeVisible();

  await rows.evaluate((body, name) => {
    new MutationObserver((_, observer) => {
      const [row, ...rest] = body.querySelectorAll("tr");
      if (rest.length > 0 || !row?.textContent?.includes(name)) return;
      observer.disconnect();
      queueMicrotask(() => row.click());
    }).observe(body, { childList: true, subtree: true });
  }, campaign.name);
  await searchInput(page).fill(campaign.name);

  await expect(page).toHaveURL(detail);
});

test("ignores a status in the URL that is not an option", async ({ page }) => {
  await page.goto("/admin/notifications?status=bogus,");
  const main = page.getByRole("main");
  await expect(page).toHaveURL("/admin/notifications");
  await expect(main.getByText(UNREAD)).toBeVisible();
  await expect(main.getByText(READ)).toBeVisible();
});

test("names the unread marker", async ({ page }) => {
  await page.goto("/admin/notifications");
  const row = page.getByRole("main").getByRole("row").filter({
    hasText: UNREAD,
  });
  await expect(row.getByRole("img", { name: "Unread" })).toBeVisible();
});

test("puts search before the status filter", async ({ page }) => {
  await page.goto("/admin/notifications");
  const controls = page
    .getByRole("main")
    .getByRole("toolbar")
    .locator("input, button");
  await expect(controls.first()).toHaveAttribute(
    "placeholder",
    "Search notifications...",
  );
});

test("clears the row selection with Esc, after any open layer", async ({
  page,
}) => {
  await page.goto("/admin/notifications");
  const checkbox = page.getByRole("checkbox", {
    name: `Select notification: ${UNREAD}`,
  });
  await checkbox.click();
  await page
    .getByRole("toolbar")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page.getByRole("alertdialog")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(checkbox).toBeChecked();

  await page.keyboard.press("Escape");
  await expect(checkbox).not.toBeChecked();
});

test("gives the breadcrumb Home link a 24 px target and the shared ring", async ({
  page,
}) => {
  await page.goto("/admin/notifications");
  const home = page
    .getByRole("navigation", { name: "breadcrumb" })
    .getByRole("link", { name: "Home" });
  expect((await home.boundingBox())?.height).toBeGreaterThanOrEqual(24);
  await home.focus();
  await expect(home).toHaveCSS("outline-style", "none");
  await expect(home).not.toHaveCSS("box-shadow", "none");
});

test("closes the phone sidebar with the first Esc", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Toggle Sidebar" }).click();
  const sheet = page.getByRole("dialog", { name: "Sidebar" });
  const link = sheet.getByRole("link", { name: "Brands" });
  await link.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
});
