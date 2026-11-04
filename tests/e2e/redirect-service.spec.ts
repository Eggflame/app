import type { APIResponse } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedPayoutScenario, uniqueSuffix } from "../helpers/seed";
import { expectToast } from "../helpers/ui";
import { BASE_URL, SHORT_LINK_BASE_URL } from "../setup/sandbox";

const SCRIPT_MARKERS = /<script|<html|javascript:/i;

function expectInert(response: APIResponse): void {
  expect(response.headers()["set-cookie"]).toBeUndefined();
  expect(response.headers()["content-type"] ?? "").not.toContain("text/html");
  expect(response.headers()["cache-control"]).toBe("no-store");
}

test.describe("redirect service", () => {
  test("serves a minted link as a bare 302 and follows the destination", async ({
    page,
    request,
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

    const destination = page
      .getByRole("main")
      .getByLabel(`Short link destination for ${creatorName}`, {
        exact: true,
      });
    const mint = page.getByRole("button", {
      name: `Mint short link for ${creatorName}`,
    });
    await destination.fill("https://brand.test/redirect-target");
    await expect(mint).toBeEnabled();
    await mint.click();
    await expectToast(page, "Short link minted");

    const link = await prisma.trackedLink.findUniqueOrThrow({
      where: { deliverableId: deliverable.id },
      select: { slug: true },
    });

    const redirect = await request.get(`${SHORT_LINK_BASE_URL}/${link.slug}`, {
      maxRedirects: 0,
    });
    expect(redirect.status()).toBe(302);
    expect(redirect.headers().location).toBe(
      "https://brand.test/redirect-target",
    );
    expectInert(redirect);
    expect(await redirect.text()).not.toMatch(SCRIPT_MARKERS);

    await page
      .getByRole("button", {
        name: `Edit short link destination for ${creatorName}`,
      })
      .click();
    const popover = page.getByRole("dialog");
    await popover.getByRole("textbox").fill("https://brand.test/repointed");
    await popover.getByRole("button", { name: "Save" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Change destination" })
      .click();
    await expectToast(page, "Short link destination updated");

    await expect
      .poll(async () => {
        const response = await request.get(
          `${SHORT_LINK_BASE_URL}/${link.slug}`,
          { maxRedirects: 0 },
        );
        return response.headers().location;
      })
      .toBe("https://brand.test/repointed");
  });

  test("counts a browser click in both counters and a bot fetch in clickCount only", async ({
    page,
    request,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
      select: { id: true },
    });
    // The browser follows the 302 for real, so the destination must resolve
    // inside the sandbox; a static asset of the app under test does.
    const destination = `${BASE_URL}/static/logo.png`;
    const { slug } = await prisma.trackedLink.create({
      data: {
        slug: `count-${uniqueSuffix()}`,
        destinationUrl: destination,
        deliverableId: deliverable.id,
      },
      select: { slug: true },
    });

    const readCounters = () =>
      prisma.trackedLink.findUniqueOrThrow({
        where: { slug },
        select: { clickCount: true, filteredClickCount: true },
      });
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const readDailyClicks = () =>
      prisma.trackedLinkDailyClicks.findMany({
        where: { trackedLink: { slug } },
        select: { day: true, clickCount: true, filteredClickCount: true },
      });

    const botFetch = await request.get(`${SHORT_LINK_BASE_URL}/${slug}`, {
      maxRedirects: 0,
    });
    expect(botFetch.status()).toBe(302);
    await expect
      .poll(readCounters)
      .toEqual({ clickCount: 1, filteredClickCount: 0 });
    await expect
      .poll(readDailyClicks)
      .toEqual([{ day: today, clickCount: 1, filteredClickCount: 0 }]);

    await page.setContent(`<a href="${SHORT_LINK_BASE_URL}/${slug}">go</a>`);
    await page.getByRole("link", { name: "go" }).click();
    await expect(page).toHaveURL(destination);
    await expect
      .poll(readCounters)
      .toEqual({ clickCount: 2, filteredClickCount: 1 });
    await expect
      .poll(readDailyClicks)
      .toEqual([{ day: today, clickCount: 2, filteredClickCount: 1 }]);
  });

  test("answers health checks and refuses unknown slugs", async ({
    request,
  }) => {
    const health = await request.get(`${SHORT_LINK_BASE_URL}/health`);
    expect(health.status()).toBe(200);
    expectInert(health);

    const unknown = await request.get(`${SHORT_LINK_BASE_URL}/zzzzzzzz`, {
      maxRedirects: 0,
    });
    expect(unknown.status()).toBe(404);
    expect(unknown.headers().location).toBeUndefined();
    expectInert(unknown);
    expect(await unknown.text()).not.toMatch(SCRIPT_MARKERS);

    const robots = await request.get(`${SHORT_LINK_BASE_URL}/robots.txt`);
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain("Disallow: /");
    expectInert(robots);
  });
});
