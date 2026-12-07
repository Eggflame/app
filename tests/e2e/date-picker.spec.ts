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

    await clickAndAwaitServerAction(page, save);
    expect((await readDeadline())?.toISOString()).toBe(
      `${dateInputValue(tomorrow)}T00:00:00.000Z`,
    );

    await main.getByRole("button", { name: "Clear date" }).click();
    await expect(trigger).toHaveText("Pick a date");
    await clickAndAwaitServerAction(page, save);
    expect(await readDeadline()).toBeNull();
  });
});
