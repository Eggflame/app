import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedPayoutScenario } from "../helpers/seed";
import { expectToast } from "../helpers/ui";
import { SHORT_LINK_BASE_URL } from "../setup/sandbox";

const SLUG_PATTERN = /^[0-9bcdfghjklmnpqrstvwxyz]{8}$/;

/** `exact` matters: "Copy tracked link for X" contains the field's own label. */
function shortUrlField(page: Page, creatorName: string): Locator {
  return page
    .getByRole("main")
    .getByLabel(`Tracked link for ${creatorName}`, { exact: true });
}

function destinationField(page: Page, creatorName: string): Locator {
  return page
    .getByRole("main")
    .getByLabel(`Tracked link destination for ${creatorName}`, { exact: true });
}

/** The tracked-link block itself, so unrelated row controls are not asserted on. */
function trackedLinkSection(page: Page, creatorName: string): Locator {
  return page.getByRole("region", {
    name: `Tracked link section for ${creatorName}`,
  });
}

async function expandRow(
  page: Page,
  campaignId: string,
  creatorName: string,
): Promise<void> {
  await page.goto(`/admin/campaigns/${campaignId}`);
  await page.getByRole("button", { name: `Expand ${creatorName}` }).click();
}

test.describe("tracked links", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("mints, copies and repoints a deliverable's tracked link", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const creatorName = scenario.creator.name;
    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
      select: { id: true },
    });

    await expandRow(page, scenario.campaign.campaignId, creatorName);

    const destinationInput = destinationField(page, creatorName);
    await expect(destinationInput).toBeVisible();
    await expect(shortUrlField(page, creatorName)).toHaveCount(0);

    await destinationInput.fill("https://brand.test/launch");
    await page
      .getByRole("button", { name: `Create tracked link for ${creatorName}` })
      .click();
    await expectToast(page, "Tracked link created");

    const link = await prisma.trackedLink.findUniqueOrThrow({
      where: { deliverableId: deliverable.id },
    });
    expect(link.slug).toMatch(SLUG_PATTERN);
    expect(link.destinationUrl).toBe("https://brand.test/launch");
    expect(link.clickCount).toBe(0);
    expect(link.filteredClickCount).toBe(0);
    expect(link.expiresAt).toBeNull();

    const shortUrl = `${SHORT_LINK_BASE_URL}/${link.slug}`;
    await expect(shortUrlField(page, creatorName)).toHaveValue(shortUrl);

    await page
      .getByRole("button", { name: `Copy tracked link for ${creatorName}` })
      .click();
    await expectToast(page, "Tracked link copied");
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(shortUrl);

    await page
      .getByRole("button", {
        name: `Edit tracked link destination for ${creatorName}`,
      })
      .click();
    const popover = page.getByRole("dialog");
    await popover.getByRole("textbox").fill("https://brand.test/relaunch");
    await popover.getByRole("button", { name: "Save" }).click();
    await expectToast(page, "Tracked link destination updated");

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
    await expect(shortUrlField(page, creatorName)).toHaveValue(shortUrl);
  });

  test("offers no way to mint a second link or delete the existing one", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const creatorName = scenario.creator.name;
    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
      select: { id: true },
    });

    await prisma.trackedLink.create({
      data: {
        deliverableId: deliverable.id,
        destinationUrl: "https://brand.test/existing",
        slug: `zz${Math.random().toString(36).slice(2, 8)}`.slice(0, 8),
      },
    });

    await expandRow(page, scenario.campaign.campaignId, creatorName);

    await expect(shortUrlField(page, creatorName)).toBeVisible();
    await expect(destinationField(page, creatorName)).toHaveCount(0);
    await expect(
      page.getByRole("button", {
        name: `Create tracked link for ${creatorName}`,
      }),
    ).toHaveCount(0);
    const section = trackedLinkSection(page, creatorName);
    await expect(section).toBeVisible();
    await expect(
      section.getByRole("button", { name: /delete|remove|unlink/i }),
    ).toHaveCount(0);

    await expect(
      prisma.trackedLink.create({
        data: {
          deliverableId: deliverable.id,
          destinationUrl: "https://brand.test/second",
          slug: "bcdfghjk",
        },
      }),
    ).rejects.toThrow();

    expect(
      await prisma.trackedLink.count({
        where: { deliverableId: deliverable.id },
      }),
    ).toBe(1);
  });
});
