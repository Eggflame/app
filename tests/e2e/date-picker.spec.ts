import type { Locator } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedPayoutScenario } from "../helpers/seed";
import { clickAndAwaitServerAction } from "../helpers/ui";

function dateInputValue(date: Date): string {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

test.describe("date picker", () => {
  test("the deliverable deadline saves the value the native date input sent, picked and cleared with the keyboard", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const deliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: scenario.lineItemId },
      select: { id: true },
    });
    const readDeadline = async () =>
      (
        await prisma.deliverable.findUniqueOrThrow({
          where: { id: deliverable.id },
          select: { deadline: true },
        })
      ).deadline;

    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}/deliverables/${deliverable.id}`,
    );
    const main = page.getByRole("main");
    const trigger = main.getByRole("button", { name: "Deadline", exact: true });
    const save = page.getByRole("button", { name: "Save changes" });
    await expect(trigger).toHaveText("Pick a date");
    const width = async () => (await trigger.boundingBox())?.width;
    const emptyWidth = await width();

    await trigger.focus();
    await page.keyboard.press("Enter");
    const calendar = page.getByRole("dialog").getByRole("grid");
    await expect(calendar).toBeVisible();
    await expect(calendar).toHaveAccessibleName(/\w+ \d{4}/);
    await page.keyboard.press("Escape");
    await expect(calendar).toBeHidden();
    await expect(trigger).toBeFocused();

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    await page.keyboard.press("Enter");
    await expect(calendar).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(calendar).toBeHidden();
    await expect(trigger).toHaveText(
      new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(tomorrow),
    );
    expect(await width()).toBe(emptyWidth);

    await clickAndAwaitServerAction(page, save);
    expect((await readDeadline())?.toISOString()).toBe(
      `${dateInputValue(tomorrow)}T00:00:00.000Z`,
    );

    await trigger.focus();
    await page.keyboard.press("Tab");
    await expect(
      main.getByRole("button", { name: "Clear date" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(trigger).toHaveText("Pick a date");
    await expect(trigger).toBeFocused();
    await expect(calendar).toBeHidden();
    await clickAndAwaitServerAction(page, save);
    expect(await readDeadline()).toBeNull();
  });

  test("the chosen day keeps its own hover colour in dark mode", async ({
    page,
    stripe,
  }) => {
    const scenario = await seedPayoutScenario(stripe);
    const deliverable = await prisma.deliverable.update({
      where: { lineItemId: scenario.lineItemId },
      data: { deadline: new Date("2026-12-15T00:00:00.000Z") },
      select: { id: true },
    });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(
      `/admin/campaigns/${scenario.campaign.campaignId}/deliverables/${deliverable.id}`,
    );
    await page
      .getByRole("main")
      .getByRole("button", { name: "Deadline", exact: true })
      .click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    const dialog = page.getByRole("dialog");
    const hoverColour = async (day: Locator) => {
      await day.hover();
      return day.evaluate(async (element) => {
        await Promise.all(
          element.getAnimations().map((animation) => animation.finished),
        );
        return getComputedStyle(element).backgroundColor;
      });
    };

    const selected = await hoverColour(
      dialog.getByRole("button", { name: /December 15th/ }),
    );
    const other = await hoverColour(
      dialog.getByRole("button", { name: /December 16th/ }),
    );
    expect(selected).not.toBe(other);
  });
});
