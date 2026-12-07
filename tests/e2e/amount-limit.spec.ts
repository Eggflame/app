import type { Page } from "@playwright/test";
import type { FakeStripeClient } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedCampaign, seedPayoutScenario } from "../helpers/seed";

const AMOUNT_CENTS = 99_999_999;
const AMOUNT = "999,999.99";

async function clippedAmounts(page: Page, scrollTables: boolean) {
  return page.evaluate(
    ({ amount, scrollTables }) => {
      const problems: string[] = [];
      const main = document.querySelector("main");
      if (!main) return ["no main element"];
      const targets = [...main.querySelectorAll<HTMLElement>("*")].filter(
        (el) => {
          const text =
            el instanceof HTMLInputElement
              ? el.value
              : [...el.childNodes]
                  .filter((node) => node.nodeType === Node.TEXT_NODE)
                  .map((node) => node.textContent)
                  .join("");
          return text.includes(amount) && el.getClientRects().length > 0;
        },
      );
      if (targets.length === 0) return ["shows no largest amount"];
      for (const el of targets) {
        const label = el.getAttribute("aria-label") ?? el.textContent?.trim();
        if (scrollTables) el.scrollIntoView({ inline: "end" });
        if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
          problems.push(`"${label}" is cut off in its own box`);
        }
        const rect = el.getBoundingClientRect();
        if (rect.left < -1 || rect.right > window.innerWidth + 1) {
          problems.push(`"${label}" is outside the screen`);
        }
        for (let box = el.parentElement; box; box = box.parentElement) {
          const style = getComputedStyle(box);
          const holds =
            box.tagName === "TD" ||
            style.overflowX !== "visible" ||
            Number.parseFloat(style.borderRightWidth) > 0;
          if (!holds) continue;
          const outer = box.getBoundingClientRect();
          if (rect.left < outer.left - 1 || rect.right > outer.right + 1) {
            problems.push(`"${label}" is wider than its <${box.tagName}>`);
            break;
          }
        }
      }
      return problems;
    },
    { amount: AMOUNT, scrollTables },
  );
}

async function seedTwoReleasablePayouts(stripe: FakeStripeClient) {
  const { brand, creator, campaign } = await seedPayoutScenario(stripe, {
    amountCents: AMOUNT_CENTS,
    invoiceStatus: "paid",
    deliverableApproved: true,
  });
  const second = await seedCampaign(brand.brandId, [
    { creatorId: creator.creatorId, amountCents: AMOUNT_CENTS },
  ]);
  const lineItemId = second.lineItemIds[0];
  const campaignId = campaign.campaignId;
  await prisma.campaignLineItem.update({
    where: { id: lineItemId },
    data: { campaignId },
  });
  await prisma.deliverable.update({
    where: { lineItemId },
    data: { status: "approved" },
  });
  await prisma.payout.create({
    data: { campaignId, lineItemId, currency: campaign.currency },
  });
  return `/admin/campaigns/${campaignId}?tab=payouts`;
}

async function seedLargestAmounts(stripe: FakeStripeClient) {
  const scenario = await seedPayoutScenario(stripe, {
    amountCents: AMOUNT_CENTS,
  });
  const draft = await seedCampaign(scenario.brand.brandId, [
    { creatorId: scenario.creator.creatorId, amountCents: AMOUNT_CENTS },
  ]);
  await prisma.campaign.update({
    where: { id: draft.campaignId },
    data: { platformFeeAmount: AMOUNT_CENTS },
  });
  await prisma.invoice.updateMany({
    where: { stripeInvoiceId: scenario.stripeInvoiceId },
    data: { stripeInvoiceAmountDue: AMOUNT_CENTS },
  });
  const campaign = `/admin/campaigns/${scenario.campaign.campaignId}`;
  const routes: [string, boolean][] = [
    ["/admin/campaigns?perPage=100", false],
    ["/admin/invoices?perPage=100", false],
    ["/admin/payouts?perPage=100", false],
    [campaign, false],
    [`${campaign}?tab=payouts`, false],
    [`/admin/campaigns/${draft.campaignId}`, true],
  ];

  return { draft, routes };
}

test("the largest amount fits its cell at 375 and 1280", async ({
  page,
  stripe,
}) => {
  const { routes } = await seedLargestAmounts(stripe);
  const failures: string[] = [];
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [route, scrollTables] of routes) {
      await page.goto(route);
      await page
        .waitForFunction(
          (amount) =>
            document.querySelector("main")?.textContent?.includes(amount) ||
            [...document.querySelectorAll("input")].some((input) =>
              input.value.includes(amount),
            ),
          AMOUNT,
          { timeout: 10_000 },
        )
        .catch(() => {});
      for (const problem of await clippedAmounts(page, scrollTables)) {
        failures.push(`${width} ${route}: ${problem}`);
      }
    }
  }
  expect(failures).toEqual([]);
});

test("the amount input refuses a keystroke above the limit", async ({
  page,
  stripe,
}) => {
  const { draft } = await seedLargestAmounts(stripe);
  await page.goto(`/admin/campaigns/${draft.campaignId}`);
  const input = page.getByRole("textbox", { name: "Amount, line 1" });
  await input.focus();
  await input.fill("999999");
  await expect(input).toHaveValue("999999");
  await input.fill("9999999");
  await expect(input).toHaveValue("999999");
});

test("a stored amount above the limit names the field to fix on save", async ({
  page,
  stripe,
}) => {
  const { draft } = await seedLargestAmounts(stripe);
  await prisma.campaignLineItem.updateMany({
    where: { campaignId: draft.campaignId },
    data: { amount: AMOUNT_CENTS + 1 },
  });
  await page.goto(`/admin/campaigns/${draft.campaignId}`);
  const message = page.getByText("Line 1 amount can be at most 999,999.99");
  await expect(message).toBeVisible();
  await page.getByRole("textbox", { name: "Campaign name" }).fill("Renamed");
  await expect(message).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save changes" }),
  ).toBeDisabled();
});

test("an invoice total above the limit blocks saving", async ({
  page,
  stripe,
}) => {
  const { draft } = await seedLargestAmounts(stripe);
  await prisma.campaign.update({
    where: { id: draft.campaignId },
    data: { platformFeeAmount: 100 },
  });
  await page.goto(`/admin/campaigns/${draft.campaignId}`);
  await page.getByRole("textbox", { name: "Campaign name" }).fill("Renamed");
  await expect(
    page.getByText("Invoice total can be at most 999,999.99"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save changes" }),
  ).toBeDisabled();
});

test("the payouts tab and line items fit a 375 screen", async ({
  page,
  stripe,
}) => {
  const { draft, routes } = await seedLargestAmounts(stripe);
  const bulkPayouts = await seedTwoReleasablePayouts(stripe);
  await page.setViewportSize({ width: 375, height: 800 });
  const targets = [
    bulkPayouts,
    routes.find(([route]) => route.endsWith("?tab=payouts"))?.[0] ?? "",
    `/admin/campaigns/${draft.campaignId}`,
  ];
  for (const route of targets) {
    await page.goto(route);
    await expect(page.locator("main table:visible").first()).toBeVisible();
    if (route === bulkPayouts) {
      await expect(
        page.getByRole("checkbox", { name: "Select all releasable payouts" }),
      ).toBeVisible();
    }
    const scrolling = await page.evaluate(() =>
      [...document.querySelectorAll("main table")]
        .filter((table) => table.getClientRects().length > 0)
        .map((table) => {
          const box = table.parentElement?.closest("div") as HTMLElement;
          return Math.max(
            table.getBoundingClientRect().width - box.clientWidth,
            box.scrollWidth - box.clientWidth,
          );
        })
        .filter((overflow) => overflow > 1),
    );
    expect(scrolling, route).toEqual([]);
  }
});
