import type { APIResponse } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedPayoutScenario } from "../helpers/seed";
import { expectToast } from "../helpers/ui";
import { SHORT_LINK_BASE_URL } from "../setup/sandbox";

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

    await page.goto(`/admin/campaigns/${scenario.campaign.campaignId}`);
    await page.getByRole("button", { name: `Expand ${creatorName}` }).click();

    await page
      .getByRole("main")
      .getByLabel(`Tracked link destination for ${creatorName}`, {
        exact: true,
      })
      .fill("https://brand.test/redirect-target");
    await page
      .getByRole("button", { name: `Create tracked link for ${creatorName}` })
      .click();
    await expectToast(page, "Tracked link created");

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
        name: `Edit tracked link destination for ${creatorName}`,
      })
      .click();
    const popover = page.getByRole("dialog");
    await popover.getByRole("textbox").fill("https://brand.test/repointed");
    await popover.getByRole("button", { name: "Save" }).click();
    await expectToast(page, "Tracked link destination updated");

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
