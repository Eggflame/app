import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedChannel, seedPayoutScenario, uniqueSuffix } from "../helpers/seed";
import { confirm, expectToast } from "../helpers/ui";

function publicationCell(page: Page): Locator {
  return page.getByRole("main").getByTestId("deliverable-publication");
}

function signOffStage(page: Page): Locator {
  return page.getByRole("main").getByRole("button", { name: /^Approved:/ });
}

test.describe("deliverable publication facts", () => {
  test("marks a deliverable published with a url and channel, leaving sign-off alone", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const channel = await seedChannel(scenario.creator.creatorId, {
      platform: "instagram",
      handle: `@published-${uniqueSuffix()}`,
    });
    const url = `https://www.instagram.com/p/${uniqueSuffix()}/`;

    await page.goto(`/admin/campaigns/${scenario.campaign.campaignId}`);
    await expect(publicationCell(page)).toContainText("Not published");
    await expect(signOffStage(page)).toHaveAccessibleName(
      "Approved: Awaiting sign-off",
    );

    await page
      .getByRole("main")
      .getByRole("button", { name: "Mark published" })
      .click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Mark deliverable published")).toBeVisible();

    const submit = dialog.getByRole("button", { name: "Mark published" });
    const urlField = dialog.getByLabel("Published URL");
    await urlField.fill(url);
    await expect(urlField).toHaveValue(url);
    await expect(submit).toBeDisabled();

    await dialog.getByRole("combobox", { name: "Channel" }).click();
    await page
      .getByRole("option", { name: new RegExp(channel.handle) })
      .click();
    await expect(submit).toBeEnabled();
    await submit.click();

    await expectToast(page, "Deliverable marked as published");

    const cell = publicationCell(page);
    await expect(cell.getByRole("link")).toHaveAttribute("href", url);
    await expect(cell).toContainText(channel.handle);
    await expect(signOffStage(page)).toHaveAccessibleName(
      "Approved: Awaiting sign-off",
    );

    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
    });
    expect(deliverable.publishedUrl).toBe(url);
    expect(deliverable.channelId).toBe(channel.channelId);
    expect(deliverable.publishedAt).not.toBeNull();
    expect(deliverable.status).toBe("pending");
  });

  test("keeps the publication facts when the deliverable is signed off", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const channel = await seedChannel(scenario.creator.creatorId, {
      platform: "tiktok",
      handle: `@signed-off-${uniqueSuffix()}`,
    });
    const url = `https://www.tiktok.com/@x/video/${uniqueSuffix()}`;

    await prisma.deliverable.update({
      where: { lineItemId: scenario.lineItemId },
      data: {
        publishedUrl: url,
        publishedAt: new Date(),
        channelId: channel.channelId,
      },
    });

    await page.goto(`/admin/campaigns/${scenario.campaign.campaignId}`);
    await expect(publicationCell(page).getByRole("link")).toHaveAttribute(
      "href",
      url,
    );

    await confirm(page, {
      trigger: page
        .getByRole("main")
        .getByRole("button", { name: "Approve", exact: true }),
      confirm: "Approve",
      exact: true,
    });
    await expectToast(page, /Approved .*deliverable/);

    await page.goto(`/admin/campaigns/${scenario.campaign.campaignId}`);
    await expect(signOffStage(page)).toHaveAccessibleName(
      "Approved: Deliverable approved",
    );
    await expect(publicationCell(page).getByRole("link")).toHaveAttribute(
      "href",
      url,
    );

    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
    });
    expect(deliverable.status).toBe("approved");
    expect(deliverable.publishedUrl).toBe(url);
    expect(deliverable.channelId).toBe(channel.channelId);
  });
});
