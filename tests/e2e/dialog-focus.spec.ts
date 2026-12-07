import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import {
  seedBrand,
  seedCampaign,
  seedCreator,
  seedPayoutScenario,
} from "../helpers/seed";

test.describe("dialog focus return", () => {
  test("the Void invoice dialog returns focus to Invoice actions", async ({
    page,
    stripe,
  }) => {
    const { stripeInvoiceId } = await seedPayoutScenario(stripe);
    const invoice = await prisma.invoice.findUniqueOrThrow({
      where: { stripeInvoiceId },
    });

    await page.goto(`/admin/invoices/${invoice.id}`);
    const actions = page.getByRole("button", { name: "Invoice actions" });
    const dialog = page.getByRole("alertdialog");

    await actions.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Void invoice" }).press("Enter");
    await expect(dialog).toBeVisible();
    await expect(page.getByRole("menu")).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(actions).toBeFocused();

    await actions.click();
    await page.getByRole("menuitem", { name: "Void invoice" }).click();
    await expect(page.getByRole("menu")).toBeHidden();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(actions).toBeFocused();
  });

  test("the bulk Approve dialog returns focus to its button and keeps the selection", async ({
    page,
  }) => {
    const brand = await seedBrand();
    const [first, second] = await Promise.all([seedCreator(), seedCreator()]);
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: first.creatorId },
      { creatorId: second.creatorId },
    ]);
    await prisma.campaign.update({
      where: { id: campaign.campaignId },
      data: { status: "active", activatedAt: new Date() },
    });

    await page.goto(`/admin/campaigns/${campaign.campaignId}?tab=deliverables`);
    await page
      .getByRole("row")
      .filter({ hasText: first.name })
      .getByRole("checkbox")
      .check();
    const approve = page.getByRole("button", { name: "Approve 1" });
    const dialog = page.getByRole("alertdialog");

    await approve.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(approve).toBeFocused();

    await approve.click();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(approve).toBeFocused();
  });

  test("command search returns focus to Search after a click and Esc", async ({
    page,
  }) => {
    await page.goto("/admin");
    const search = page.getByRole("button", { name: /^Search/ });
    const dialog = page.getByRole("dialog");

    await search.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(search).toBeFocused();
  });

  test("a dialog opened from a menu that stays open keeps focus in the menu", async ({
    page,
  }) => {
    await page.goto("/admin");
    await page.getByRole("button", { name: /@/ }).click();
    const logOut = page.getByRole("menuitem", { name: "Log out" });
    const dialog = page.getByRole("alertdialog");

    await logOut.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(logOut).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () => document.activeElement?.closest('[role="menu"]') != null,
        ),
      )
      .toBe(true);
  });

  test("a dialog with a trigger returns focus to it even when a click did not focus it", async ({
    page,
  }) => {
    await page.goto("/admin/settings/members");
    const invite = page.getByRole("button", { name: "Invite member" });
    const dialog = page.getByRole("dialog");

    await page.getByRole("link", { name: "Home" }).first().focus();
    await invite.evaluate((element: HTMLElement) => element.click());
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(invite).toBeFocused();
  });
});
