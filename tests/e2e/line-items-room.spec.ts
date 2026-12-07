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
      const { left, right, top, bottom } = el.getBoundingClientRect();
      return { left, right, top, bottom };
    };
    const creator = field("Creator, line 1");
    const card = creator.closest("table")?.parentElement;
    const feeLabel = [...(card?.querySelectorAll("label, span, td") ?? [])]
      .filter((el) => el.textContent?.trim() === "Platform fee")
      .at(-1);
    return {
      cardScrollPx: (card?.scrollWidth ?? 0) - (card?.clientWidth ?? 0),
      pageScrollPx:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
      card: box(card),
      remove: box(document.querySelector('[aria-label="Remove line 1"]')),
      creatorHiddenPx: creator.scrollWidth - creator.clientWidth,
      creator: box(creator),
      deliverable: box(field("Deliverable, line 1")),
      amount: box(field("Amount, line 1").closest("[data-slot=input-group]")),
      fee: box(field("Platform fee amount").closest("[data-slot=input-group]")),
      feeLabel: box(feeLabel),
    };
  });
}

function expectRoom(layout: Awaited<ReturnType<typeof lineItemsLayout>>) {
  expect(layout.creatorHiddenPx, "the creator name is cut").toBeLessThanOrEqual(
    0,
  );
  expect(layout.deliverable.top, "one row").toBeLessThan(layout.creator.bottom);
  expect(layout.amount.top, "one row").toBeLessThan(layout.creator.bottom);
  expect(layout.deliverable.left).toBeGreaterThan(layout.creator.right);
  expect(layout.amount.left).toBeGreaterThan(layout.deliverable.right);
  expect(layout.remove.right).toBeLessThanOrEqual(layout.card.right);
  expect(layout.cardScrollPx).toBeLessThanOrEqual(0);
  expect(layout.fee.left).toBeCloseTo(layout.amount.left, 0);
  expect(layout.fee.right).toBeCloseTo(layout.amount.right, 0);
}

async function openDraft(page: Page, stripe: FakeStripeClient) {
  const brand = await seedBrand();
  const creator = await seedWideCreator(stripe);
  const draft = await seedCampaign(brand.brandId, [
    { creatorId: creator.creatorId },
  ]);
  await page.goto(`/admin/campaigns/${draft.campaignId}`);
}

test.use({ viewport: { width: 1280, height: 900 } });

test("the edit form shows the whole creator name with deliverable and amount on its row at 1280", async ({
  page,
  stripe,
}) => {
  await openDraft(page, stripe);
  expectRoom(await lineItemsLayout(page));
});

test("the new form shows the whole creator name with deliverable and amount on its row at 1280", async ({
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

for (const width of [320, 375, 768, 1024]) {
  test(`the campaign form does not scroll sideways and keeps every line item control in the card at ${width}`, async ({
    page,
    stripe,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openDraft(page, stripe);
    const layout = await lineItemsLayout(page);
    expect(layout.pageScrollPx).toBeLessThanOrEqual(0);
    expect(layout.cardScrollPx).toBeLessThanOrEqual(0);
    for (const control of [
      layout.creator,
      layout.deliverable,
      layout.amount,
      layout.remove,
      layout.fee,
      layout.feeLabel,
    ]) {
      expect(control.left).toBeGreaterThanOrEqual(layout.card.left);
      expect(control.right).toBeLessThanOrEqual(layout.card.right);
    }
  });
}

test("every section of the campaign form starts its label and its fields on the same two edges", async ({
  page,
  stripe,
}) => {
  await openDraft(page, stripe);
  await expect(page.getByLabel("Creator, line 1")).toHaveValue(CREATOR_NAME);
  const sections = await page.evaluate(() =>
    [...document.querySelectorAll("main section > div")]
      .filter((grid) => grid.children.length === 2)
      .map((grid) => ({
        label: Math.round(grid.children[0].getBoundingClientRect().left),
        fieldLeft: Math.round(grid.children[1].getBoundingClientRect().left),
        fieldRight: Math.round(grid.children[1].getBoundingClientRect().right),
      })),
  );
  expect(sections.length).toBeGreaterThanOrEqual(3);
  expect(new Set(sections.map((s) => s.label)).size).toBe(1);
  expect(new Set(sections.map((s) => s.fieldLeft)).size).toBe(1);
  expect(new Set(sections.map((s) => s.fieldRight)).size).toBe(1);
  expect(sections[0].fieldLeft).toBeGreaterThan(sections[0].label + 200);
});
