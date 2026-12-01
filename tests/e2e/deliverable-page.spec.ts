import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedPayoutScenario } from "../helpers/seed";

async function deliverableIdFor(lineItemId: string): Promise<string> {
  const deliverable = await prisma.deliverable.findUniqueOrThrow({
    where: { lineItemId },
    select: { id: true },
  });
  return deliverable.id;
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
});
