import type { Page } from "@playwright/test";
import type { FakeStripeClient } from "../fakes";
import { expect, test } from "../fixtures";
import {
  seedBrand,
  seedCampaign,
  seedCreatorWithVerifiedConnect,
} from "../helpers/seed";
import { selectComboboxOption } from "../helpers/ui";

const CREATOR_NAME = "Maximiliane Hafenschmidt";

function seedWideCreator(stripe: FakeStripeClient) {
  return seedCreatorWithVerifiedConnect(stripe, {
    name: CREATOR_NAME,
    channels: [
      { platform: "youtube", handle: "@maximiliane" },
      { platform: "instagram", handle: "@maximiliane" },
      { platform: "tiktok", handle: "@maximiliane" },
    ],
  });
}

async function lineItemsLayout(page: Page) {
  await expect(page.getByLabel("Creator, line 1")).toHaveValue(CREATOR_NAME);
  return page.evaluate(() => {
    const field = (label: string) => {
      const el = document.querySelector<HTMLInputElement>(
        `[aria-label="${label}"]`,
      );
      if (!el) throw new Error(`no field "${label}"`);
      return el;
    };
    const box = (el: Element | null | undefined) => {
      if (!el) throw new Error("missing element");
      const { left, right, width } = el.getBoundingClientRect();
      return { left, right, width };
    };
    const creator = field("Creator, line 1");
    const card = creator.closest("table")?.parentElement;
    return {
      cardScrollPx: (card?.scrollWidth ?? 0) - (card?.clientWidth ?? 0),
      card: box(card),
      remove: box(document.querySelector('[aria-label="Remove line 1"]')),
      creatorHiddenPx: creator.scrollWidth - creator.clientWidth,
      deliverable: box(field("Deliverable, line 1")),
      amount: box(field("Amount, line 1").closest("[data-slot=input-group]")),
      fee: box(field("Platform fee amount").closest("[data-slot=input-group]")),
    };
  });
}

function expectRoom(layout: Awaited<ReturnType<typeof lineItemsLayout>>) {
  expect(layout.creatorHiddenPx, "the creator name is cut").toBeLessThanOrEqual(
    0,
  );
  expect(layout.remove.left).toBeGreaterThanOrEqual(layout.card.left);
  expect(layout.remove.right).toBeLessThanOrEqual(layout.card.right);
  expect(layout.deliverable.width).toBeGreaterThanOrEqual(240);
  expect(layout.fee.left).toBeCloseTo(layout.amount.left, 0);
  expect(layout.fee.right).toBeCloseTo(layout.amount.right, 0);
}

test.use({ viewport: { width: 1280, height: 900 } });

test("the edit form gives each line item column the room its content needs", async ({
  page,
  stripe,
}) => {
  const brand = await seedBrand();
  const creator = await seedWideCreator(stripe);
  const draft = await seedCampaign(brand.brandId, [
    { creatorId: creator.creatorId },
  ]);
  await page.goto(`/admin/campaigns/${draft.campaignId}`);
  expectRoom(await lineItemsLayout(page));
});

test("the new form gives each line item column the room its content needs", async ({
  page,
  stripe,
}) => {
  const brand = await seedBrand({
    stripeCustomerId: await stripe.seedCustomer(),
  });
  await seedWideCreator(stripe);
  await page.goto("/admin/campaigns/new");
  await selectComboboxOption(
    page,
    "Select a brand…",
    brand.name,
    new RegExp(brand.name),
  );
  await page.getByRole("button", { name: "Add line" }).click();
  const creatorInput = page.getByLabel("Creator, line 1");
  await creatorInput.click();
  await creatorInput.pressSequentially(CREATOR_NAME);
  await page.getByRole("option", { name: CREATOR_NAME }).first().click();
  expectRoom(await lineItemsLayout(page));
});

for (const width of [700, 900, 1024]) {
  test(`the line items card holds every control without a sideways scroll at ${width}`, async ({
    page,
    stripe,
  }) => {
    const brand = await seedBrand();
    const creator = await seedWideCreator(stripe);
    const draft = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/admin/campaigns/${draft.campaignId}`);
    const layout = await lineItemsLayout(page);
    expect(layout.cardScrollPx).toBeLessThanOrEqual(0);
    expect(layout.remove.right).toBeLessThanOrEqual(layout.card.right);
    expect(layout.deliverable.width).toBeGreaterThanOrEqual(120);
  });
}
