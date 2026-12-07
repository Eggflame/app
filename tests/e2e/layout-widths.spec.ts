import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedPayoutScenario } from "../helpers/seed";

const WIDTHS = [375, 768, 1024];
const THEMES = ["light", "dark"] as const;

async function layoutProblems(
  page: Page,
  expectsMoney: boolean,
): Promise<string[]> {
  return page.evaluate((expectsMoney) => {
    const problems: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) {
      problems.push(
        `page scrolls sideways: ${root.scrollWidth} > ${root.clientWidth}`,
      );
    }
    const main = document.querySelector("main");
    if (!main) return [...problems, "no main element"];
    for (const input of main.querySelectorAll<HTMLElement>("input, textarea")) {
      const { width } = input.getBoundingClientRect();
      if (input.offsetParent && width < 64) {
        problems.push(
          `a field named "${input.getAttribute("name")}" is ${width}px wide`,
        );
      }
    }
    const money = /[€$£]\s?\d/;
    let amounts = 0;
    for (const el of main.querySelectorAll<HTMLElement>("*")) {
      const ownText = [...el.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join("");
      if (!money.test(ownText)) continue;
      amounts += 1;
      if (el.scrollWidth > el.clientWidth + 1) {
        problems.push(`"${ownText.trim()}" is cut off inside its own box`);
        continue;
      }
      const rect = el.getBoundingClientRect();
      for (
        let box: HTMLElement | null = el.parentElement;
        box && box !== main.parentElement;
        box = box.parentElement
      ) {
        const style = getComputedStyle(box);
        const clips = ["hidden", "clip"].includes(style.overflowX);
        const bordered =
          Number.parseFloat(style.borderLeftWidth) > 0 &&
          Number.parseFloat(style.borderRightWidth) > 0;
        if (style.overflowX === "auto" || style.overflowX === "scroll") break;
        if (!clips && !bordered) continue;
        const boxRect = box.getBoundingClientRect();
        if (rect.left < boxRect.left - 1 || rect.right > boxRect.right + 1) {
          problems.push(`"${ownText.trim()}" is wider than its box`);
          break;
        }
      }
    }
    for (const table of main.querySelectorAll("table")) {
      const box = table.parentElement;
      if (box && table.offsetWidth > box.clientWidth + 1) {
        problems.push(
          `a table is ${table.offsetWidth}px wide in a ${box.clientWidth}px box`,
        );
      }
      for (const th of table.querySelectorAll<HTMLElement>("thead th")) {
        if (!th.offsetParent) continue;
        const clipped = [th, ...th.querySelectorAll<HTMLElement>("*")].some(
          (el) =>
            (el === th || getComputedStyle(el).textOverflow === "ellipsis") &&
            el.scrollWidth > el.clientWidth + 1,
        );
        if (clipped) {
          problems.push(`the "${th.textContent?.trim()}" header is cut off`);
        }
      }
    }
    if (expectsMoney && amounts === 0) problems.push("shows no amounts");
    return problems;
  }, expectsMoney);
}

test.describe("admin detail and settings pages between breakpoints", () => {
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      test(`show every amount in full and never scroll sideways at ${width} in ${theme}`, async ({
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
        const deliverable = await prisma.deliverable.findUniqueOrThrow({
          where: { lineItemId: scenario.lineItemId },
        });
        const platform = await prisma.platform.findFirstOrThrow();
        const longEmail = `a-colleague-with-a-long-address-${Date.now()}@example.com`;
        await prisma.member.create({
          data: {
            organization: { connect: { id: platform.organizationId } },
            role: "member",
            createdAt: new Date(),
            user: {
              create: { email: longEmail, name: longEmail, role: "admin" },
            },
          },
        });
        const campaign = `/admin/campaigns/${scenario.campaign.campaignId}`;
        const routes: [string, boolean, boolean][] = [
          [`/admin/invoices/${invoice.id}`, true, true],
          [`/admin/payouts/${scenario.payoutId}`, true, true],
          [campaign, true, true],
          [`${campaign}?tab=payouts`, true, false],
          [`${campaign}/deliverables/${deliverable.id}`, true, true],
          [`/admin/brands/${scenario.brand.organizationId}`, false, true],
          [`/admin/creators/${creator.organizationId}`, false, false],
          [
            `/admin/brands/${scenario.brand.organizationId}?tab=campaigns`,
            false,
            true,
          ],
          [
            `/admin/creators/${creator.organizationId}?tab=campaigns`,
            false,
            true,
          ],
          ["/admin/settings/legal-entity", false, true],
          ["/admin/settings/account", false, true],
          ["/admin/settings/members", false, true],
        ];

        await page.emulateMedia({ colorScheme: theme });
        await page.setViewportSize({ width, height: 900 });
        const failures: string[] = [];
        for (const [route, expectsMoney, onPhone] of routes) {
          if (width < 768 && !onPhone) continue;
          await page.goto(route);
          await expect(page.locator("html")).toHaveClass(
            new RegExp(`\\b${theme}\\b`),
          );
          for (const problem of await layoutProblems(page, expectsMoney)) {
            failures.push(`${route}: ${problem}`);
          }
        }
        expect(failures).toEqual([]);
      });
    }
  }
});

test("the form footer message takes at most two lines on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/admin/campaigns/new");
  const footer = page.locator('[data-variant="save"]');
  const message = footer.getByText("Add a name and pick a brand");
  await expect(message).toBeVisible();
  const lines = await message.evaluate(
    (el) =>
      el.getBoundingClientRect().height /
      Number.parseFloat(getComputedStyle(el).lineHeight),
  );
  expect(lines).toBeLessThanOrEqual(2);

  const discard = await footer
    .getByRole("button", { name: "Discard" })
    .boundingBox();
  const save = await footer
    .getByRole("button", { name: "Save draft" })
    .boundingBox();
  expect(discard).not.toBeNull();
  expect(save).not.toBeNull();
  expect(save?.y).toBe(discard?.y);
  expect((save?.x ?? 0) + (save?.width ?? 0)).toBeLessThanOrEqual(375);
});

test("a short release blocker is left-aligned above its button on a phone", async ({
  page,
  stripe,
}) => {
  const { payoutId } = await seedPayoutScenario(stripe, {
    deliverableApproved: true,
  });
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(`/admin/payouts/${payoutId}`);
  const footer = page.locator('[data-variant="actions"]');
  const button = footer.getByRole("button", { name: "Release anyway" });
  await expect(button).toBeVisible();
  const bar = await footer.boundingBox();
  const list = await footer.getByRole("list").boundingBox();
  const release = await button.boundingBox();
  expect(bar).not.toBeNull();
  expect(list).not.toBeNull();
  expect(release).not.toBeNull();
  expect(release?.y).toBeGreaterThan(list?.y ?? 0);
  expect(list?.x).toBe(bar?.x);
});

test("the wrapped save footer does not cover Show less on a phone", async ({
  page,
  stripe,
}) => {
  const { campaign } = await seedPayoutScenario(stripe);
  await prisma.campaign.update({
    where: { id: campaign.campaignId },
    data: {
      brief: Array.from({ length: 60 }, (_, i) => `Paragraph ${i}.`).join(
        "\n\n",
      ),
    },
  });
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(`/admin/campaigns/${campaign.campaignId}`);
  await page.getByRole("button", { name: "Show more" }).click();
  await page.getByRole("textbox", { name: "Brief" }).click();
  await page.keyboard.type("x");
  const footer = page.locator('[data-variant="save"]');
  await expect(
    footer.getByRole("button", { name: "Save changes" }),
  ).toBeVisible();
  await page
    .getByText("Paragraph 30.")
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  const less = page.getByRole("button", { name: "Show less" });
  await expect
    .poll(async () => {
      const pill = await less.boundingBox();
      const bar = await footer.boundingBox();
      return pill && bar ? bar.y - (pill.y + pill.height) : null;
    })
    .toBeGreaterThanOrEqual(0);
});
