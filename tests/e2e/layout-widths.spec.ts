import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedPayoutScenario } from "../helpers/seed";
import { waitForHydration } from "../helpers/ui";

const WIDTHS = [768, 1024];
const THEMES = ["light", "dark"] as const;

async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) {
      problems.push(
        `page scrolls sideways: ${root.scrollWidth} > ${root.clientWidth}`,
      );
    }
    const main = document.querySelector("main");
    if (!main) return [...problems, "no main element"];
    const money = /[€$£]\s?\d/;
    for (const el of main.querySelectorAll<HTMLElement>("*")) {
      const ownText = [...el.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join("");
      if (!money.test(ownText)) continue;
      const rect = el.getBoundingClientRect();
      for (
        let box: HTMLElement | null = el.parentElement;
        box && box !== main.parentElement;
        box = box.parentElement
      ) {
        const style = getComputedStyle(box);
        const clips = style.overflowX !== "visible";
        const bordered =
          Number.parseFloat(style.borderLeftWidth) > 0 &&
          Number.parseFloat(style.borderRightWidth) > 0;
        if (!clips && !bordered) continue;
        const boxRect = box.getBoundingClientRect();
        if (rect.left < boxRect.left - 1 || rect.right > boxRect.right + 1) {
          problems.push(`"${ownText.trim()}" is wider than its box`);
          break;
        }
      }
    }
    return problems;
  });
}

test.describe("admin detail and settings pages between breakpoints", () => {
  test("show every amount in full and never scroll sideways", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe, {
      amountCents: 1_850_000,
    });
    const invoice = await prisma.invoice.findFirstOrThrow({
      where: { stripeInvoiceId: scenario.stripeInvoiceId },
    });
    const creator = await prisma.creator.findUniqueOrThrow({
      where: { id: scenario.creator.creatorId },
    });
    const routes = [
      `/admin/invoices/${invoice.id}`,
      `/admin/payouts/${scenario.payoutId}`,
      `/admin/brands/${scenario.brand.organizationId}`,
      `/admin/creators/${creator.organizationId}`,
      "/admin/settings/legal-entity",
      "/admin/settings/account",
      "/admin/settings/members",
    ];

    const failures: string[] = [];
    for (const theme of THEMES) {
      await page.emulateMedia({ colorScheme: theme });
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        for (const route of routes) {
          await page.goto(route);
          await waitForHydration(page);
          await expect(page.locator("html")).toHaveClass(
            new RegExp(`\\b${theme}\\b`),
          );
          for (const problem of await layoutProblems(page)) {
            failures.push(`${route} at ${width} in ${theme}: ${problem}`);
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });
});
