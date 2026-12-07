import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedPayoutScenario } from "../helpers/seed";

const LIST_ROUTES = [
  "/admin",
  "/admin/campaigns",
  "/admin/campaigns/new",
  "/admin/brands",
  "/admin/brands/new",
  "/admin/creators",
  "/admin/invoices",
  "/admin/payouts",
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
  const detailRoutes: [string, string][] = [
    [`/admin/brands/${scenario.brand.organizationId}`, scenario.brand.name],
    [`/admin/creators/${creator.organizationId}`, scenario.creator.name],
    [`/admin/campaigns/${campaign.campaignId}`, campaign.name],
    [
      `/admin/campaigns/${campaign.campaignId}/deliverables/${deliverable.id}`,
      campaign.name,
    ],
    [`/admin/invoices/${invoice.id}`, campaign.name],
    [`/admin/payouts/${scenario.payoutId}`, scenario.creator.name],
  ];

  const titles = new Map<string, string>();
  const visit = async (route: string) => {
    await page.goto(route);
    await expect(page).toHaveTitle(/^.+ \| Eggflame$/);
    titles.set(route, await page.title());
  };

  for (const route of [...LIST_ROUTES, ...detailRoutes.map(([r]) => r)]) {
    await visit(route);
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  }
  for (const [route, name] of detailRoutes) {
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

test("the first Tab shows a skip link that moves focus to the content", async ({
  page,
}) => {
  await page.goto("/admin/campaigns");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
});
