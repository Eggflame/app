import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedChannel, seedPayoutScenario, uniqueSuffix } from "../helpers/seed";
import { clickAndAwaitServerAction, expectToast } from "../helpers/ui";

function publicationCell(page: Page): Locator {
  return page.getByRole("main").getByTestId("deliverable-publication");
}

function postLink(cell: Locator, url: string): Locator {
  return cell.locator(`a[href="${url}"]`);
}

async function expectShortLink(
  cell: Locator,
  name: string,
  url: string | RegExp,
): Promise<void> {
  const link = cell.getByRole("link", { name, exact: true });
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("href", url);
  await expect(link).toHaveText(name, { useInnerText: true });
  await expect(cell).not.toContainText("@");
  await expect(cell).not.toContainText("https://");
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
    await expectShortLink(cell, "Instagram post", url);
    await expectShortLink(
      cell,
      channel.handle.slice(1),
      `https://instagram.com/${channel.handle.slice(1)}`,
    );
    await expect(approveButton(page)).toBeVisible();

    await page.setViewportSize({ width: 1440, height: 900 });
    const [post, pencil] = await Promise.all([
      postLink(cell, url).boundingBox(),
      cell.getByRole("button", { name: /^Edit .+ publication$/ }).boundingBox(),
    ]);
    if (!post || !pencil) throw new Error("publication row did not render");
    expect(pencil.x - (post.x + post.width)).toBeLessThanOrEqual(16);

    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
    });
    expect(deliverable.publishedUrl).toBe(url);
    expect(deliverable.channelId).toBe(channel.channelId);
    expect(deliverable.publishedAt).not.toBeNull();
    expect(deliverable.status).toBe("pending");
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
    await clickAndAwaitServerAction(
      page,
      form.getByRole("button", { name: "Save" }),
    );
    await expectToast(page, "Deliverable published");
    await expect(postLink(publicationCell(page), youtubeUrl)).toBeVisible();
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
      .getByRole("option", {
        name: new RegExp(`Substack · ${first.handle.slice(1)}`),
      })
      .click();
    await expect(save).toBeEnabled();
    await clickAndAwaitServerAction(page, save);

    await expectToast(page, "Post URL updated");
    const cell = publicationCell(page);
    await expectShortLink(
      cell,
      `${new URL(substackUrl).hostname.split(".")[0]} · Substack post`,
      substackUrl,
    );
    await expectShortLink(
      cell,
      first.handle.slice(1),
      `https://${first.handle.slice(1)}.substack.com`,
    );

    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
    });
    expect(deliverable.publishedUrl).toBe(substackUrl);
    expect(deliverable.channelId).toBe(first.channelId);
    expect(deliverable.publishedAt).toEqual(before.publishedAt);
  });
});
