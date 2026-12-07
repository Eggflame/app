import type { Page } from "@playwright/test";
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

for (const width of [375, 1280]) {
  test(`the largest amount fits its cell at 375 and 1280: ${width}`, async ({
    page,
    stripe,
  }) => {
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

    await page.setViewportSize({ width, height: 900 });
    const failures: string[] = [];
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
        failures.push(`${route}: ${problem}`);
      }
    }
    expect(failures).toEqual([]);
  });
}
