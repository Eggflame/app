import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedChannel, seedPayoutScenario, uniqueSuffix } from "../helpers/seed";
import { expectToast } from "../helpers/ui";

function publicationCell(page: Page): Locator {
  return page.getByRole("main").getByTestId("deliverable-publication");
}

function postLink(cell: Locator, url: string): Locator {
  const { host, pathname } = new URL(url);
  const shortened = `${host.replace(/^www\./, "")}${pathname === "/" ? "" : pathname}`;
  return cell.getByRole("link", { name: shortened });
}

function approveButton(page: Page): Locator {
  return page
    .getByRole("main")
    .getByRole("button", { name: "Approve deliverable" });
}

async function deliverableIdFor(lineItemId: string): Promise<string> {
  const deliverable = await prisma.deliverable.findUniqueOrThrow({
    where: { lineItemId },
    select: { id: true },
  });
  return deliverable.id;
}

test.describe("deliverable publication facts", () => {
  test("publishes on saving a post url whose platform matches one channel, leaving sign-off alone", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const channel = await seedChannel(scenario.creator.creatorId, {
      platform: "instagram",
      handle: `@published-${uniqueSuffix()}`,
    });
    const url = `https://www.instagram.com/p/${uniqueSuffix()}/`;
    const deliverableId = await deliverableIdFor(scenario.lineItemId);

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}/deliverables/${deliverableId}`,
    );
    const form = publicationCell(page);
    const submit = form.getByRole("button", { name: "Save" });
    const urlField = form.getByLabel(/^Post URL for /);
    await expect(urlField).toBeVisible();
    await expect(
      form.getByRole("button", { name: "Mark published" }),
    ).toHaveCount(0);
    await expect(approveButton(page)).toBeVisible();
    await expect(submit).toBeDisabled();

    await urlField.fill(url);
    await expect(urlField).toHaveValue(url);
    await expect(form.getByRole("combobox", { name: "Channel" })).toHaveCount(
      0,
    );
    await expect(form.getByRole("img", { name: "Instagram" })).toBeVisible();
    await expect(submit).toBeEnabled();
    await submit.click();

    await expectToast(page, "Deliverable published");

    const cell = publicationCell(page);
    await expect(postLink(cell, url)).toHaveAttribute("href", url);
    await expect(cell).toContainText(channel.handle);
    await expect(approveButton(page)).toBeVisible();

    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
    });
    expect(deliverable.publishedUrl).toBe(url);
    expect(deliverable.channelId).toBe(channel.channelId);
    expect(deliverable.publishedAt).not.toBeNull();
    expect(deliverable.status).toBe("pending");
  });

  test("asks for the channel when the post url matches none of the creator's channels", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const channel = await seedChannel(scenario.creator.creatorId, {
      platform: "instagram",
      handle: `@picked-${uniqueSuffix()}`,
    });
    const url = `https://example-${uniqueSuffix()}.substack.com/p/post`;
    const deliverableId = await deliverableIdFor(scenario.lineItemId);

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}/deliverables/${deliverableId}`,
    );
    const form = publicationCell(page);
    const submit = form.getByRole("button", { name: "Save" });
    await form.getByLabel(/^Post URL for /).fill(url);

    const channelSelect = form.getByRole("combobox", { name: "Channel" });
    await expect(channelSelect).toBeVisible();
    await expect(submit).toBeDisabled();

    await channelSelect.click();
    await page
      .getByRole("option", { name: new RegExp(channel.handle) })
      .click();
    await expect(submit).toBeEnabled();
    await submit.click();

    await expectToast(page, "Deliverable published");
    await expect(postLink(publicationCell(page), url)).toHaveAttribute(
      "href",
      url,
    );

    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
    });
    expect(deliverable.publishedUrl).toBe(url);
    expect(deliverable.channelId).toBe(channel.channelId);
    expect(deliverable.publishedAt).not.toBeNull();
  });

  test("edits the post url to another platform and asks for the channel", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const first = await seedChannel(scenario.creator.creatorId, {
      platform: "substack",
      handle: `@letters-${uniqueSuffix()}`,
    });
    await seedChannel(scenario.creator.creatorId, {
      platform: "substack",
      handle: `@notes-${uniqueSuffix()}`,
    });
    const youtubeUrl = `https://www.youtube.com/watch?v=${uniqueSuffix()}`;
    const substackUrl = `https://example-${uniqueSuffix()}.substack.com/p/hello`;
    const deliverableId = await deliverableIdFor(scenario.lineItemId);

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}/deliverables/${deliverableId}`,
    );
    const form = publicationCell(page);
    await form.getByLabel(/^Post URL for /).fill(youtubeUrl);
    await expect(form.getByRole("combobox", { name: "Channel" })).toHaveCount(
      0,
    );
    await form.getByRole("button", { name: "Save" }).click();
    await expectToast(page, "Deliverable published");
    const before = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
    });

    await publicationCell(page)
      .getByRole("button", { name: /^Edit .*publication$/ })
      .click();
    const popover = page.getByRole("dialog");
    const urlField = popover.getByLabel(/^Post URL for /);
    await expect(urlField).toHaveValue(youtubeUrl);
    await urlField.fill(substackUrl);
    await expect(popover.getByRole("img", { name: "Substack" })).toBeVisible();

    const channelSelect = popover.getByRole("combobox", { name: "Channel" });
    await expect(channelSelect).toBeVisible();
    const save = popover.getByRole("button", { name: "Save" });
    await expect(save).toBeDisabled();

    await channelSelect.click();
    await page
      .getByRole("option", { name: new RegExp(`Substack · ${first.handle}`) })
      .click();
    await expect(save).toBeEnabled();
    await save.click();

    await expectToast(page, "Post URL updated");
    const cell = publicationCell(page);
    await expect(cell.getByRole("img", { name: "Substack" })).toBeVisible();
    await expect(cell).toContainText(first.handle);
    await expect(postLink(cell, substackUrl)).toHaveAttribute(
      "href",
      substackUrl,
    );

    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
    });
    expect(deliverable.publishedUrl).toBe(substackUrl);
    expect(deliverable.channelId).toBe(first.channelId);
    expect(deliverable.publishedAt).toEqual(before.publishedAt);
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
    const deliverableId = await deliverableIdFor(scenario.lineItemId);

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}/deliverables/${deliverableId}`,
    );
    await expect(postLink(publicationCell(page), url)).toHaveAttribute(
      "href",
      url,
    );

    await approveButton(page).click();
    await expectToast(page, /Approved .*deliverable/);

    await page.reload();
    await page
      .getByRole("main")
      .getByRole("button", { name: "More actions" })
      .click();
    await expect(
      page.getByRole("menuitem", { name: "Undo approval" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(approveButton(page)).toBeHidden();
    await expect(postLink(publicationCell(page), url)).toHaveAttribute(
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
