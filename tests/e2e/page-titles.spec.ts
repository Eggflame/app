import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedPayoutScenario } from "../helpers/seed";

const LIST_ROUTES: [string, string][] = [
  ["/admin", "Home"],
  ["/admin/campaigns", "Campaigns"],
  ["/admin/campaigns/new", "Campaigns"],
  ["/admin/brands", "Brands"],
  ["/admin/brands/new", "Brands"],
  ["/admin/creators", "Creators"],
  ["/admin/invoices", "Invoices"],
  ["/admin/payouts", "Payouts"],
];

const OUTSIDE_NAV_ROUTES = [
  "/admin/notifications",
  "/admin/settings/account",
  "/admin/settings/legal-entity",
  "/admin/settings/members",
];

test("every admin page has its own title and marks its sidebar item", async ({
  page,
  stripe,
}) => {
  const scenario = await seedPayoutScenario(stripe);
  const { campaign } = scenario;
  const [creator, deliverable, invoice] = await Promise.all([
    prisma.creator.findUniqueOrThrow({
      where: { id: scenario.creator.creatorId },
      select: { organizationId: true },
    }),
    prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
      select: { id: true },
    }),
    prisma.invoice.findFirstOrThrow({
      where: { stripeInvoiceId: scenario.stripeInvoiceId },
      select: { id: true },
    }),
  ]);
  const detailRoutes: [string, string, string][] = [
    [
      `/admin/brands/${scenario.brand.organizationId}`,
      "Brands",
      scenario.brand.name,
    ],
    [
      `/admin/creators/${creator.organizationId}`,
      "Creators",
      scenario.creator.name,
    ],
    [`/admin/campaigns/${campaign.campaignId}`, "Campaigns", campaign.name],
    [
      `/admin/campaigns/${campaign.campaignId}/deliverables/${deliverable.id}`,
      "Campaigns",
      campaign.name,
    ],
    [`/admin/invoices/${invoice.id}`, "Invoices", campaign.name],
    [`/admin/payouts/${scenario.payoutId}`, "Payouts", scenario.creator.name],
  ];

  const titles = new Map<string, string>();
  const visit = async (route: string) => {
    await page.goto(route);
    await expect(page).toHaveTitle(/^.+ \| Eggflame$/);
    titles.set(route, await page.title());
  };

  for (const [route, item] of [...LIST_ROUTES, ...detailRoutes]) {
    await visit(route);
    await expectCurrentItem(page, item);
  }
  for (const [route, , name] of detailRoutes) {
    expect(titles.get(route)).toContain(name);
  }
  for (const route of OUTSIDE_NAV_ROUTES) {
    await visit(route);
  }

  const duplicates = [...titles].filter(
    ([, title], _, all) => all.filter(([, t]) => t === title).length > 1,
  );
  expect(duplicates).toEqual([]);
});

test("the sidebar marks a nested item after in-app navigation", async ({
  page,
}) => {
  await page.goto("/admin");
  await page.getByRole("button", { name: "Search…" }).click();
  await page.getByRole("option", { name: "Brands" }).click();
  await expect(page).toHaveURL(/\/admin\/brands$/);
  await expectCurrentItem(page, "Brands");
});

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 375, height: 667 },
]) {
  test(`the first Tab shows a skip link that moves focus to the content at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/admin/campaigns");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    const box = await skip.boundingBox();
    expect(box?.width).toBeGreaterThan(40);
    expect(box?.height).toBeGreaterThan(20);
    await page.keyboard.press("Enter");
    await expect(page.locator("#main-content")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      page.locator("#main-content").getByRole("link", { name: "Home" }),
    ).toBeFocused();
  });
}

async function expectCurrentItem(page: Page, name: string) {
  const current = page
    .getByRole("navigation", { name: "Main" })
    .locator('[aria-current="page"]');
  await expect(current).toHaveCount(1);
  await expect(current).toHaveText(name);
}
