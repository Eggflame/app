import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedPayoutScenario, uniqueSuffix } from "../helpers/seed";

async function deliverableIdFor(lineItemId: string): Promise<string> {
  const deliverable = await prisma.deliverable.findUniqueOrThrow({
    where: { lineItemId },
    select: { id: true },
  });
  return deliverable.id;
}

function headline(main: Locator): Locator {
  return main.getByTestId("clicks-headline");
}

async function openDeliverable(
  page: Page,
  campaignId: string,
  deliverableId: string,
) {
  await page.goto(
    `/admin/campaigns/${campaignId}/deliverables/${deliverableId}`,
  );
  return page.getByRole("main");
}

test.describe("deliverable page lock notice", () => {
  test("explains a cancelled campaign and links back to it", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const campaignId = scenario.campaign.campaignId;
    const deliverableId = await deliverableIdFor(scenario.lineItemId);
    await prisma.campaign.update({
      where: { id: campaignId },
      data: { status: "cancelled", cancelledAt: new Date() },
    });

    const main = await openDeliverable(page, campaignId, deliverableId);

    const notice = main.getByText(/^This campaign was cancelled on /);
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("no payout will be released");
    await expect(
      main.getByRole("link", { name: "Open campaign" }),
    ).toHaveAttribute("href", `/admin/campaigns/${campaignId}`);
    await expect(
      main.getByRole("button", { name: "Approve deliverable" }),
    ).toHaveCount(0);
  });

  test("explains an archived campaign with an archived badge", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const campaignId = scenario.campaign.campaignId;
    const deliverableId = await deliverableIdFor(scenario.lineItemId);
    await prisma.campaign.update({
      where: { id: campaignId },
      data: { archivedAt: new Date() },
    });

    const main = await openDeliverable(page, campaignId, deliverableId);

    const notice = main.getByText(/^This campaign was archived on /);
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("Unarchive the campaign to edit.");
    await expect(main.getByText("Archived", { exact: true })).toBeVisible();
    await expect(
      main.getByRole("link", { name: "Open campaign" }),
    ).toHaveAttribute("href", `/admin/campaigns/${campaignId}`);
  });

  test("shows no notice on an active campaign", async ({ page, stripe }) => {
    const scenario = await seedPayoutScenario(stripe);
    const campaignId = scenario.campaign.campaignId;
    const deliverableId = await deliverableIdFor(scenario.lineItemId);

    const main = await openDeliverable(page, campaignId, deliverableId);

    await expect(
      main.getByRole("button", { name: "Approve deliverable" }),
    ).toBeVisible();
    await expect(main.getByText(/^This campaign was /)).toHaveCount(0);
    await expect(main.getByRole("link", { name: "Open campaign" })).toHaveCount(
      0,
    );
  });
});

test.describe("deliverable page clicks headline", () => {
  test("shows the human clicks, the bot count and the chart", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const campaignId = scenario.campaign.campaignId;
    const deliverableId = await deliverableIdFor(scenario.lineItemId);
    await prisma.trackedLink.create({
      data: {
        deliverableId,
        destinationUrl: "https://brand.test/headline",
        slug: `headline-${uniqueSuffix()}`,
        clickCount: 1140,
        filteredClickCount: 1064,
      },
    });

    const main = await openDeliverable(page, campaignId, deliverableId);

    await expect(
      headline(main).getByText("1,064 clicks", { exact: true }),
    ).toBeVisible();
    await expect(
      headline(main).getByText("76 excluded as bots", { exact: true }),
    ).toBeVisible();
    await expect(
      main.getByRole("button", {
        name: `Reset clicks for ${scenario.creator.name}`,
      }),
    ).toBeVisible();
    await expect(
      main.getByRole("figure", { name: "Daily clicks, last 28 days" }),
    ).toBeVisible();
  });

  test("shows a flat chart at zero once a short link exists", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const campaignId = scenario.campaign.campaignId;
    const deliverableId = await deliverableIdFor(scenario.lineItemId);
    await prisma.trackedLink.create({
      data: {
        deliverableId,
        destinationUrl: "https://brand.test/fresh",
        slug: `fresh-${uniqueSuffix()}`,
      },
    });

    const main = await openDeliverable(page, campaignId, deliverableId);

    await expect(
      headline(main).getByText("0 clicks", { exact: true }),
    ).toBeVisible();
    await expect(
      headline(main).getByText("0 excluded as bots", { exact: true }),
    ).toBeVisible();
    await expect(
      main.getByRole("figure", { name: "Daily clicks, last 28 days" }),
    ).toBeVisible();
    await expect(
      main.getByRole("button", { name: /^Reset clicks for / }),
    ).toHaveCount(0);
  });
});
