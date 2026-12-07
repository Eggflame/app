import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import {
  seedBrand,
  seedCampaign,
  seedChannel,
  seedCreator,
  uniqueSuffix,
} from "../helpers/seed";

const MAX_NAME = 120;

function longName(prefix: string) {
  return `${prefix} ${uniqueSuffix()} `.padEnd(MAX_NAME, "Longname ");
}

async function seedLongNames(campaignName = longName("Campaign")) {
  const brand = await seedBrand({ name: longName("Brand") });
  const creator = await seedCreator();
  const channel = await seedChannel(creator.creatorId, {
    platform: "youtube",
    handle: "@averyveryverylongcreatorhandlethatkeepsgoing",
  });
  const campaign = await seedCampaign(
    brand.brandId,
    [{ creatorId: creator.creatorId, description: longName("Brief") }],
    { name: campaignName },
  );
  const deliverable = await prisma.deliverable.update({
    where: { lineItemId: campaign.lineItemIds[0] },
    data: {
      channelId: channel.channelId,
      publishedUrl: "https://www.youtube.com/watch?v=seeded",
      publishedAt: new Date("2026-11-18T12:00:00Z"),
    },
    select: { id: true },
  });
  return {
    brandPath: `/admin/brands/${brand.organizationId}`,
    deliverablePath: `/admin/campaigns/${campaign.campaignId}/deliverables/${deliverable.id}`,
  };
}

async function expectOneLineBreadcrumb(page: Page) {
  const list = page
    .getByRole("navigation", { name: "breadcrumb" })
    .locator("ol");
  await expect(list.locator("[aria-current=page]")).not.toBeEmpty();
  const layout = await list.evaluate((ol) => {
    const oneLine = Number.parseFloat(getComputedStyle(ol).lineHeight) * 1.5;
    return {
      tallest: Math.max(
        ol.getBoundingClientRect().height,
        ...[...ol.children].map((li) => li.getBoundingClientRect().height),
      ),
      oneLine,
      pageOverflow:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
      title: ol.querySelector("[aria-current=page]")?.getAttribute("title"),
    };
  });
  expect(layout.tallest).toBeLessThanOrEqual(layout.oneLine);
  expect(layout.pageOverflow).toBeLessThanOrEqual(0);
  return layout.title;
}

test.describe("long names on narrow screens", () => {
  for (const width of [375, 768]) {
    test(`keeps the breadcrumb on one line at ${width}`, async ({ page }) => {
      const seeded = await seedLongNames();
      await page.setViewportSize({ width, height: 800 });

      for (const path of [seeded.brandPath, seeded.deliverablePath]) {
        await page.goto(path);
        const title = await expectOneLineBreadcrumb(page);
        expect(title?.length).toBeGreaterThanOrEqual(MAX_NAME - 1);
      }
    });
  }

  for (const width of [375, 768]) {
    test(`keeps a short campaign name readable beside a long brief at ${width}`, async ({
      page,
    }) => {
      const seeded = await seedLongNames("Q4 Launch");
      await page.setViewportSize({ width, height: 800 });
      await page.goto(seeded.deliverablePath);
      await expectOneLineBreadcrumb(page);

      const campaign = page
        .getByRole("navigation", { name: "breadcrumb" })
        .getByRole("link", { name: "Q4 Launch" });
      const shown = await campaign.evaluate((link) => ({
        visible: link.clientWidth,
        full: link.scrollWidth,
      }));
      if (width >= 768) expect(shown.visible).toBe(shown.full);
      else expect(shown.visible).toBeGreaterThanOrEqual(48);
    });
  }

  for (const width of [320, 375]) {
    test(`keeps the publication handle clear of the date at ${width}`, async ({
      page,
    }) => {
      const seeded = await seedLongNames();
      await page.setViewportSize({ width, height: 800 });
      await page.goto(seeded.deliverablePath);

      const row = page.getByTestId("deliverable-publication");
      const handle = row.getByRole("link", { name: /averyvery/ });
      const date = row.getByText(/^Published \w{3} \d/);
      await expect(date).toBeVisible();
      const [a, b] = await Promise.all([
        handle.boundingBox(),
        date.boundingBox(),
      ]);
      if (!a || !b) throw new Error("publication row did not render");
      const overlaps =
        a.x < b.x + b.width &&
        b.x < a.x + a.width &&
        a.y < b.y + b.height &&
        b.y < a.y + a.height;
      expect(overlaps).toBe(false);
      expect(a.width).toBeGreaterThanOrEqual(64);
      expect(a.x + a.width).toBeLessThanOrEqual(width);
    });
  }
});
