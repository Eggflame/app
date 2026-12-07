import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import {
  seedBrand,
  seedCampaign,
  seedCreatorWithVerifiedConnect,
  seedPayoutScenario,
  uniqueSuffix,
} from "../helpers/seed";
import { expectToast, expectTooltip, tabPanel } from "../helpers/ui";
import { SHORT_LINK_BASE_URL } from "../setup/sandbox";

const SLUG_PATTERN = /^[0-9bcdfghjklmnpqrstvwxyz]{8}$/;

function destinationField(page: Page, creatorName: string): Locator {
  return page
    .getByRole("main")
    .getByLabel(`Short link destination for ${creatorName}`, { exact: true });
}

function copyButton(page: Page, creatorName: string): Locator {
  return page
    .getByRole("main")
    .getByRole("button", { name: `Copy short link for ${creatorName}` });
}

test.describe("tracked links", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("mints, copies and repoints a deliverable's short link", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const creatorName = scenario.creator.name;
    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
      select: { id: true },
    });

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}/deliverables/${deliverable.id}`,
    );

    const destinationInput = destinationField(page, creatorName);
    await expect(destinationInput).toBeVisible();
    await expect(
      page.getByRole("main").getByLabel("Deadline", { exact: true }),
    ).toHaveRole("textbox");
    await expect(copyButton(page, creatorName)).toHaveCount(0);

    const mint = page.getByRole("button", {
      name: `Mint short link for ${creatorName}`,
    });
    await destinationInput.fill("https://brand.test/launch");
    await expect(mint).toBeEnabled();
    await mint.click();
    await expectToast(page, "Short link minted");
    await expect(
      page.getByRole("figure", { name: "Daily clicks, last 28 days" }),
    ).toBeVisible();
    await expect(page.locator(".recharts-surface[tabindex]")).toHaveCount(0);

    const link = await prisma.trackedLink.findUniqueOrThrow({
      where: { deliverableId: deliverable.id },
    });
    expect(link.slug).toMatch(SLUG_PATTERN);
    expect(link.destinationUrl).toBe("https://brand.test/launch");
    expect(link.clickCount).toBe(0);
    expect(link.filteredClickCount).toBe(0);

    const shortUrl = `${SHORT_LINK_BASE_URL}/${link.slug}`;
    const shortUrlDisplay = shortUrl.replace(/^https?:\/\//, "");
    await expect(
      page.getByRole("main").getByText(shortUrlDisplay, { exact: true }),
    ).toBeVisible();

    await copyButton(page, creatorName).click();
    await expectToast(page, "Copied to clipboard");
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(shortUrl);

    const editButton = page.getByRole("button", {
      name: `Edit short link destination for ${creatorName}`,
    });
    await editButton.click();
    const popover = page.getByRole("dialog");
    await popover
      .getByRole("textbox", { name: "Edit destination URL" })
      .fill("https://brand.test/relaunch");
    await popover.getByRole("button", { name: "Save" }).click();

    const confirm = page.getByRole("alertdialog");
    await expect(confirm.getByText("Change the destination?")).toBeVisible();
    await expect(
      confirm.getByText("https://brand.test/launch", { exact: true }),
    ).toBeVisible();
    await expect(
      confirm.getByText("https://brand.test/relaunch", { exact: true }),
    ).toBeVisible();
    await confirm.getByRole("button", { name: "Change destination" }).click();
    await expectToast(page, "Short link destination updated");

    await expect
      .poll(async () => {
        const updated = await prisma.trackedLink.findUniqueOrThrow({
          where: { deliverableId: deliverable.id },
        });
        return updated.destinationUrl;
      })
      .toBe("https://brand.test/relaunch");

    const repointed = await prisma.trackedLink.findUniqueOrThrow({
      where: { deliverableId: deliverable.id },
    });
    expect(repointed.slug).toBe(link.slug);
    expect(repointed.id).toBe(link.id);

    await expect(
      page.getByRole("main").getByText("https://brand.test/relaunch"),
    ).toBeVisible();
    await expect(
      page.getByRole("main").getByText(shortUrlDisplay, { exact: true }),
    ).toBeVisible();

    await editButton.click();
    await page
      .getByRole("dialog")
      .getByRole("textbox")
      .fill("https://brand.test/third");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Save" })
      .click();
    const cancelDialog = page.getByRole("alertdialog");
    await expect(
      cancelDialog.getByText("https://brand.test/third", { exact: true }),
    ).toBeVisible();
    await cancelDialog.getByRole("button", { name: "Keep current" }).click();
    await expect(cancelDialog).toHaveCount(0);

    const kept = await prisma.trackedLink.findUniqueOrThrow({
      where: { deliverableId: deliverable.id },
    });
    expect(kept.destinationUrl).toBe("https://brand.test/relaunch");
    await expect(
      page.getByRole("main").getByText("https://brand.test/relaunch"),
    ).toBeVisible();
  });

  test("resets the click counters behind a confirm dialog", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const creatorName = scenario.creator.name;
    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
      select: { id: true },
    });
    const seeded = await prisma.trackedLink.create({
      data: {
        deliverableId: deliverable.id,
        destinationUrl: "https://brand.test/counted",
        slug: `reset-${uniqueSuffix()}`,
        clickCount: 5,
        filteredClickCount: 3,
      },
    });
    await prisma.trackedLinkDailyClicks.createMany({
      data: [
        {
          trackedLinkId: seeded.id,
          day: new Date("2026-01-01T00:00:00.000Z"),
          clickCount: 3,
          filteredClickCount: 2,
        },
        {
          trackedLinkId: seeded.id,
          day: new Date("2026-01-02T00:00:00.000Z"),
          clickCount: 2,
          filteredClickCount: 1,
        },
      ],
    });

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}/deliverables/${deliverable.id}`,
    );

    const main = page.getByRole("main");
    await expect(
      main
        .getByTestId("clicks-headline")
        .getByText("3 clicks", { exact: true }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: `Reset clicks for ${creatorName}` })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText("Reset clicks for this link?")).toBeVisible();
    await expect(dialog.getByText("cannot be recovered")).toBeVisible();
    await dialog.getByRole("button", { name: "Reset clicks" }).click();
    await expectToast(page, "Clicks reset");

    await expect
      .poll(async () => {
        const updated = await prisma.trackedLink.findUniqueOrThrow({
          where: { deliverableId: deliverable.id },
        });
        return [updated.clickCount, updated.filteredClickCount];
      })
      .toEqual([0, 0]);

    const reset = await prisma.trackedLink.findUniqueOrThrow({
      where: { deliverableId: deliverable.id },
    });
    expect(reset.slug).toBe(seeded.slug);
    expect(reset.destinationUrl).toBe("https://brand.test/counted");
    expect(
      await prisma.trackedLinkDailyClicks.count({
        where: { trackedLinkId: seeded.id },
      }),
    ).toBe(0);

    await expect(
      main
        .getByTestId("clicks-headline")
        .getByText("0 clicks", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: `Reset clicks for ${creatorName}` }),
    ).toHaveCount(0);
  });

  test("charts the last 28 days of clicks and keeps a flat chart after a reset", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const creatorName = scenario.creator.name;
    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
      select: { id: true },
    });
    const seeded = await prisma.trackedLink.create({
      data: {
        deliverableId: deliverable.id,
        destinationUrl: "https://brand.test/charted",
        slug: `chart-${uniqueSuffix()}`,
        clickCount: 16,
        filteredClickCount: 12,
      },
    });
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const daysAgo = (days: number) =>
      new Date(today.getTime() - days * 24 * 60 * 60 * 1000);
    await prisma.trackedLinkDailyClicks.createMany({
      data: [
        {
          trackedLinkId: seeded.id,
          day: daysAgo(0),
          clickCount: 7,
          filteredClickCount: 5,
        },
        {
          trackedLinkId: seeded.id,
          day: daysAgo(3),
          clickCount: 3,
          filteredClickCount: 3,
        },
        {
          trackedLinkId: seeded.id,
          day: daysAgo(40),
          clickCount: 6,
          filteredClickCount: 4,
        },
      ],
    });

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}/deliverables/${deliverable.id}`,
    );

    const main = page.getByRole("main");
    await expect(
      main
        .getByTestId("clicks-headline")
        .getByText("12 clicks", { exact: true }),
    ).toBeVisible();
    const chart = main.getByRole("figure", {
      name: "Daily clicks, last 28 days",
    });
    await expect(chart).toBeVisible();

    const todayLabel = new Intl.DateTimeFormat("en-US", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(today);
    const tooltip = chart.locator(".recharts-tooltip-wrapper");
    await expect(async () => {
      const box = await chart.boundingBox();
      if (!box) throw new Error("chart has no box");
      await page.mouse.move(0, 0);
      await chart.hover({ position: { x: box.width - 20, y: box.height / 2 } });
      await expect(tooltip).toContainText(todayLabel, { timeout: 1_000 });
    }).toPass();
    await expect(tooltip).toContainText("5 clicks");
    await expect(tooltip).toContainText("2 excluded as bots");

    await page
      .getByRole("button", { name: `Reset clicks for ${creatorName}` })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Reset clicks" })
      .click();
    await expectToast(page, "Clicks reset");

    await expect(chart).toBeVisible();
    await expect(async () => {
      const box = await chart.boundingBox();
      if (!box) throw new Error("chart has no box");
      await page.mouse.move(0, 0);
      await chart.hover({ position: { x: box.width - 20, y: box.height / 2 } });
      await expect(tooltip).toContainText(todayLabel, { timeout: 1_000 });
    }).toPass();
    await expect(tooltip).toContainText("0 clicks");
    await expect(tooltip).not.toContainText("excluded as bots");
  });

  test("shows per-deliverable click counts on the campaign page", async ({
    page,
    stripe,
  }) => {
    const brand = await seedBrand();
    const creator = await seedCreatorWithVerifiedConnect(stripe);
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId, description: "Tracked reel" },
      { creatorId: creator.creatorId, description: "Untracked short" },
    ]);
    await prisma.campaign.update({
      where: { id: campaign.campaignId },
      data: { status: "active", activatedAt: new Date() },
    });
    const tracked = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: campaign.lineItemIds[0] },
      select: { id: true },
    });
    await prisma.trackedLink.create({
      data: {
        deliverableId: tracked.id,
        destinationUrl: "https://brand.test/promo",
        slug: `clicks-${uniqueSuffix()}`,
        clickCount: 499,
        filteredClickCount: 412,
      },
    });

    await page.goto(`/admin/campaigns/${campaign.campaignId}?tab=deliverables`);

    const rows = tabPanel(page, "deliverables").getByRole("row");
    const badge = rows
      .filter({ hasText: "Tracked reel" })
      .getByText("412 clicks");
    await expect(badge).toBeVisible();
    await expectTooltip(page, badge, "412 clicks, 87 excluded as bots");
    await expect(
      rows
        .filter({ hasText: "Untracked short" })
        .getByRole("button", { name: "Add link" }),
    ).toBeVisible();

    await page.goto(
      `/admin/campaigns/${campaign.campaignId}/deliverables/${tracked.id}`,
    );
    await expect(
      page.getByRole("main").getByText("412 clicks", { exact: true }),
    ).toBeVisible();
  });

  test("adds a link from a popover in the deliverables tab", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const creatorName = scenario.creator.name;

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}?tab=deliverables`,
    );

    const row = tabPanel(page, "deliverables")
      .getByRole("row")
      .filter({ hasText: creatorName });
    const addLink = row.getByRole("button", { name: "Add link" });
    await expect(addLink).toBeVisible();
    await addLink.click();

    const destinationInput = page.getByLabel(
      `Short link destination for ${creatorName}`,
      { exact: true },
    );
    await expect(destinationInput).toBeFocused();

    await destinationInput.fill("not a url");
    await destinationInput.press("Enter");
    await expect(page.getByText("Enter a valid destination URL")).toBeVisible();

    await destinationInput.press("Escape");
    await expect(destinationInput).toHaveCount(0);
    await expect(addLink).toBeVisible();

    await addLink.click();
    const reopenedInput = page.getByLabel(
      `Short link destination for ${creatorName}`,
      { exact: true },
    );
    await reopenedInput.fill("brand.test/launch");
    await reopenedInput.press("Enter");

    await expect(addLink).toHaveCount(0);
    const link = await prisma.trackedLink.findFirstOrThrow({
      where: { destinationUrl: "https://brand.test/launch" },
    });
    await expect(row.getByText(link.slug)).toBeVisible();
  });

  test("deletes a short link and mints a new one with a new slug", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const creatorName = scenario.creator.name;
    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
      select: { id: true },
    });

    const original = await prisma.trackedLink.create({
      data: {
        deliverableId: deliverable.id,
        destinationUrl: "https://brand.test/existing",
        slug: `zz${Math.random().toString(36).slice(2, 8)}`.slice(0, 8),
      },
    });
    await prisma.trackedLinkDailyClicks.create({
      data: {
        trackedLinkId: original.id,
        day: new Date("2026-01-01T00:00:00.000Z"),
        clickCount: 1,
        filteredClickCount: 1,
      },
    });

    await expect(
      prisma.trackedLink.create({
        data: {
          deliverableId: deliverable.id,
          destinationUrl: "https://brand.test/second",
          slug: "bcdfghjk",
        },
      }),
    ).rejects.toThrow();

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}/deliverables/${deliverable.id}`,
    );

    await expect(copyButton(page, creatorName)).toBeVisible();
    await expect(destinationField(page, creatorName)).toHaveCount(0);

    const deleteButton = page.getByRole("button", {
      name: `Delete short link for ${creatorName}`,
    });

    await deleteButton.click();
    const dialog = page.getByRole("alertdialog");
    await expect(
      dialog.getByText("all click tracking for it is deleted"),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Keep link" }).click();
    await expect(dialog).toHaveCount(0);
    expect(
      await prisma.trackedLink.count({
        where: { deliverableId: deliverable.id },
      }),
    ).toBe(1);

    await deleteButton.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete link" })
      .click();
    await expectToast(page, "Short link deleted");

    const destinationInput = destinationField(page, creatorName);
    await expect(destinationInput).toBeVisible();
    await expect(copyButton(page, creatorName)).toHaveCount(0);
    expect(
      await prisma.trackedLink.count({
        where: { deliverableId: deliverable.id },
      }),
    ).toBe(0);
    expect(
      await prisma.trackedLinkDailyClicks.count({
        where: { trackedLinkId: original.id },
      }),
    ).toBe(0);

    await destinationInput.fill("https://brand.test/relaunch");
    await page
      .getByRole("button", { name: `Mint short link for ${creatorName}` })
      .click();
    await expectToast(page, "Short link minted");

    const minted = await prisma.trackedLink.findUniqueOrThrow({
      where: { deliverableId: deliverable.id },
    });
    expect(minted.slug).toMatch(SLUG_PATTERN);
    expect(minted.slug).not.toBe(original.slug);
    expect(minted.destinationUrl).toBe("https://brand.test/relaunch");
    await expect(
      page
        .getByRole("main")
        .getByText(
          `${SHORT_LINK_BASE_URL}/${minted.slug}`.replace(/^https?:\/\//, ""),
          { exact: true },
        ),
    ).toBeVisible();
    expect(
      await prisma.trackedLink.count({
        where: { deliverableId: deliverable.id },
      }),
    ).toBe(1);
  });
});
