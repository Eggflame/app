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
    const input = main.getByRole("textbox", { name: "Deadline", exact: true });
    const save = page.getByRole("button", { name: "Save changes" });
    await expect(input).toHaveValue("");
    await expect(input).toHaveAttribute("placeholder", "Pick a date");
    const field = main.locator('[data-slot="date-picker"]');
    const width = async () => (await field.boundingBox())?.width;
    const emptyWidth = await width();

    await input.focus();
    await page.keyboard.press("ArrowDown");
    const calendar = page.getByRole("dialog").getByRole("grid");
    await expect(calendar).toBeVisible();
    await expect(calendar).toHaveAccessibleName(/\w+ \d{4}/);
    await page.keyboard.press("Escape");
    await expect(calendar).toBeHidden();
    await expect(input).toBeFocused();

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    await page.keyboard.press("ArrowDown");
    await expect(calendar).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(calendar).toBeHidden();
    await expect(input).toHaveValue(
      new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(tomorrow),
    );
    await expect(input).toBeFocused();
    expect(await width()).toBe(emptyWidth);

    await clickAndAwaitServerAction(page, save);
    expect((await readDeadline())?.toISOString()).toBe(
      `${dateInputValue(tomorrow)}T00:00:00.000Z`,
    );

    await input.focus();
    await page.keyboard.press("Tab");
    await expect(
      main.getByRole("button", { name: "Clear date" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(input).toHaveValue("");
    await expect(input).toBeFocused();
    await expect(calendar).toBeHidden();
    await clickAndAwaitServerAction(page, save);
    expect(await readDeadline()).toBeNull();
  });

  test("a typed date is saved, text that is not a date blocks Save, and a calendar pick replaces it", async ({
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
    const input = main.getByRole("textbox", { name: "Deadline", exact: true });
    const save = page.getByRole("button", { name: "Save changes" });

    await input.fill("7 dec 2027");
    await page.keyboard.press("Enter");
    await expect(input).toHaveValue("Dec 7, 2027");
    await expect(input).not.toHaveAttribute("aria-invalid", "true");
    await clickAndAwaitServerAction(page, save);
    expect((await readDeadline())?.toISOString()).toBe(
      "2027-12-07T00:00:00.000Z",
    );

    for (const text of ["31 Feb 2026", "12/17/26"]) {
      await input.fill(text);
      await input.blur();
      await expect(input).toHaveValue(text);
      await expect(input).toHaveAttribute("aria-invalid", "true");
      await expect(main.getByRole("alert")).toHaveText("Enter a valid date");
      await expect(save).toBeDisabled();
    }

    await main.getByRole("button", { name: "Open calendar" }).click();
    const dialog = page.getByRole("dialog", { name: "Choose Deadline" });
    await dialog.locator('[data-day$="-15"] button').first().click();
    await expect(dialog).toBeHidden();
    await expect(input).toHaveValue(/ 15, \d{4}$/);
    await expect(input).not.toHaveAttribute("aria-invalid", "true");
    await expect(main.getByRole("alert")).toBeHidden();
    await expect(input).toBeFocused();
    await input.fill("8 dec 2027");
    await input.blur();
    await clickAndAwaitServerAction(page, save);
    expect((await readDeadline())?.toISOString()).toBe(
      "2027-12-08T00:00:00.000Z",
    );
  });

  test("picking the day the field already holds replaces typed text", async ({
    page,
  }) => {
    await page.goto("/admin/campaigns/new");
    const main = page.getByRole("main");
    const input = main.getByRole("textbox", {
      name: "Target go-live date",
      exact: true,
    });
    const today = new Date();
    await input.fill(dateInputValue(today));
    await input.blur();
    const shown = await input.inputValue();

    await input.fill("nope");
    await main.getByRole("button", { name: "Open calendar" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: /^Today/ }).click();
    await expect(dialog).toBeHidden();
    await expect(input).toHaveValue(shown);
  });

  test("emptying the field and pressing Tab keeps focus in the field", async ({
    page,
  }) => {
    await page.goto("/admin/campaigns/new");
    const main = page.getByRole("main");
    const input = main.getByRole("textbox", {
      name: "Target go-live date",
      exact: true,
    });
    await input.fill("2026-12-17");
    await input.blur();
    await input.focus();
    await input.press("ControlOrMeta+a");
    await input.press("Backspace");
    await input.press("Tab");
    await expect(
      main.getByRole("button", { name: "Open calendar" }),
    ).toBeFocused();
    await expect(input).toHaveValue("");
  });

  test("a click outside the open calendar keeps focus where the click landed, and unchanged text is not read again", async ({
    page,
  }) => {
    await page.goto("/admin/campaigns/new");
    const main = page.getByRole("main");
    const input = main.getByRole("textbox", {
      name: "Target go-live date",
      exact: true,
    });
    const reference = main.getByRole("textbox", { name: "Reference" });

    await main.getByRole("button", { name: "Open calendar" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("grid")).toBeVisible();
    await reference.click();
    await expect(dialog).toBeHidden();
    await page.keyboard.type("PO-1");
    await expect(reference).toHaveValue("PO-1");
    await expect(reference).toBeFocused();

    await page
      .context()
      .addCookies([{ name: "locale", value: "pt-BR", url: page.url() }]);
    await page.reload();
    await input.fill("2026-12-17");
    await input.blur();
    await expect(input).toHaveValue("17 de dez. de 2026");
    await input.press("End");
    await input.pressSequentially("x");
    await input.press("Backspace");
    await input.blur();
    await expect(input).toHaveValue("17 de dez. de 2026");
    await expect(input).not.toHaveAttribute("aria-invalid", "true");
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
      .getByRole("button", { name: "Open calendar" })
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
