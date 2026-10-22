import { expect, test } from "../fixtures";
import {
  seedCreatorWork,
  signInAsInvitedCreator,
} from "../helpers/creator-work";
import { prisma } from "../helpers/db";
import { uniqueSuffix } from "../helpers/seed";
import {
  addCreatorByEmail,
  expectToast,
  selectComboboxOption,
  waitForHydration,
} from "../helpers/ui";

test.describe("creator pages", () => {
  test("a verified creator follows their work, payouts and settings", async ({
    page,
    browser,
  }) => {
    const email = `creator-pages-${uniqueSuffix()}@example.com`;
    const organizationId = await addCreatorByEmail(page, email);
    const creator = await prisma.creator.update({
      where: { organizationId },
      data: { stripeVerified: true },
    });
    await prisma.channel.create({
      data: {
        creatorId: creator.id,
        platform: "youtube",
        handle: "pagescreator",
      },
    });
    const work = await seedCreatorWork(creator.id);

    const { context, page: creatorPage } = await signInAsInvitedCreator(
      browser,
      email,
    );
    const main = creatorPage.getByRole("main");
    const sidebar = creatorPage.locator("[data-sidebar='sidebar']");
    for (const item of ["Home", "Campaigns", "Payouts", "Settings"]) {
      await expect(sidebar.getByRole("link", { name: item })).toBeVisible();
    }

    await expect(main.getByText("In progress")).toBeVisible();
    await expect(
      main.getByText("2 deliverables awaiting payout"),
    ).toBeVisible();
    await expect(main.getByText("1 payout this year")).toBeVisible();
    await expect(
      main.getByRole("row").filter({ hasText: work.paidDeliverable }),
    ).toContainText("Paid");

    await sidebar.getByRole("link", { name: "Campaigns" }).click();
    await expect(creatorPage).toHaveURL(/\/creator\/campaigns$/);
    await waitForHydration(creatorPage);
    await expect(
      main.getByRole("heading", { name: "Campaigns" }),
    ).toBeVisible();
    const rows = main.getByRole("row").filter({ hasText: work.campaignName });
    await expect(rows).toHaveCount(3);
    await expect(rows.filter({ hasText: work.paidDeliverable })).toContainText(
      "Paid",
    );
    await expect(
      rows.filter({ hasText: work.processingDeliverable }),
    ).toContainText("Processing");
    await expect(
      rows.filter({ hasText: work.pendingDeliverable }),
    ).toContainText("Pending");
    await expect(rows.first()).toContainText(work.brandName);
    await expect(main.getByText(work.draftCampaignName)).toHaveCount(0);

    await sidebar.getByRole("link", { name: "Payouts" }).click();
    await expect(creatorPage).toHaveURL(/\/creator\/payouts$/);
    await waitForHydration(creatorPage);
    const payoutRow = main
      .getByRole("row")
      .filter({ hasText: work.campaignName });
    await expect(payoutRow).toHaveCount(1);
    await expect(payoutRow).toContainText("1,200.00");
    await expect(
      payoutRow.getByRole("link", { name: "Invoice" }),
    ).toHaveAttribute("href", work.invoicePdf);

    await sidebar.getByRole("link", { name: "Settings" }).click();
    await expect(creatorPage).toHaveURL(/\/creator\/settings$/);
    await waitForHydration(creatorPage);
    await expect(main.getByPlaceholder("Choose your country")).toBeEnabled();
    await selectComboboxOption(
      creatorPage,
      "Choose your country",
      "Germany",
      /Germany/,
      main,
    );
    await expectToast(creatorPage, "Country saved");
    await expect
      .poll(async () => {
        const saved = await prisma.creator.findUniqueOrThrow({
          where: { id: creator.id },
        });
        return saved.taxCountry;
      })
      .toBe("DE");

    const newName = `Renamed Creator ${uniqueSuffix()}`;
    const creatorName = main.getByLabel("Creator name");
    await creatorName.fill(newName);
    await creatorName.press("Tab");
    await expectToast(creatorPage, "Creator name saved");

    await creatorPage.reload();
    await waitForHydration(creatorPage);
    await expect(main.getByLabel("Creator name")).toHaveValue(newName);

    await context.close();
  });
});
