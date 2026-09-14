import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import {
  seedBrand,
  seedCampaign,
  seedCreator,
  uniqueSuffix,
} from "../helpers/seed";
import { confirm, expectToast, tabPanel } from "../helpers/ui";

test.describe("members and organization deletion", () => {
  test("invites a platform member from settings", async ({ page }) => {
    const suffix = uniqueSuffix();
    const name = `Invited Member ${suffix}`;
    const email = `member-${suffix}@example.com`;

    await page.goto("/admin/settings?tab=members");
    await tabPanel(page, "members")
      .getByRole("button", { name: "Invite member" })
      .click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Invite a member")).toBeVisible();
    await dialog.getByPlaceholder("Full name").fill(name);
    await dialog.getByPlaceholder("email@example.com").fill(email);
    await dialog.getByRole("button", { name: "Send invitation" }).click();

    await expectToast(page, "Member invited. Sign-in email sent");

    const user = await prisma.user.findFirstOrThrow({ where: { email } });
    expect(user.name).toBe(name);
    expect(user.role).toBe("admin");

    const platform = await prisma.platform.findFirstOrThrow();
    const member = await prisma.member.findFirstOrThrow({
      where: { organizationId: platform.organizationId, userId: user.id },
    });
    expect(member.role).toBe("member");

    // No goto: the admin layout revalidation must refresh the table in place.
    const row = tabPanel(page, "members")
      .getByRole("row")
      .filter({ hasText: email });
    await expect(row).toBeVisible();
    await expect(row.getByText("Pending")).toBeVisible();
  });

  test("lists a pending invitation on the people tab and keeps it on dismiss", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const email = `invitee-${suffix}@example.com`;
    const brand = await seedBrand();
    const admin = await prisma.user.findFirstOrThrow({
      where: { email: "admin@eggflame.com" },
    });
    const invitation = await prisma.invitation.create({
      data: {
        organizationId: brand.organizationId,
        email,
        role: "member",
        status: "pending",
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        inviterId: admin.id,
      },
    });

    await page.goto(`/admin/brands/${brand.organizationId}?tab=people`);
    const row = tabPanel(page, "people")
      .getByRole("row")
      .filter({ hasText: email });
    await expect(row).toBeVisible();

    const dialog = await confirm(page, {
      trigger: row.getByRole("button", { name: "Cancel invitation" }),
      title: "Cancel invitation?",
      confirm: "Keep invitation",
    });
    await expect(dialog).not.toBeVisible();

    const unchanged = await prisma.invitation.findUniqueOrThrow({
      where: { id: invitation.id },
    });
    expect(unchanged.status).toBe("pending");
  });

  test("blocks deleting a brand with an active campaign", async ({ page }) => {
    const brand = await seedBrand();
    const creator = await seedCreator();
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);
    await prisma.campaign.update({
      where: { id: campaign.campaignId },
      data: { status: "active", activatedAt: new Date() },
    });

    await page.goto(`/admin/brands/${brand.organizationId}?tab=overview`);
    const deleteButton = tabPanel(page, "overview").getByRole("button", {
      name: "Delete organization",
    });
    await expect(deleteButton).toBeDisabled();

    // The disabled button drops pointer events, so hover its tooltip-trigger
    // wrapper instead.
    await deleteButton.locator("..").hover();
    await expect(
      page
        .getByRole("tooltip")
        .filter({ hasText: "Has 1 active/completed campaign" }),
    ).toBeVisible();
  });

  test("deletes an empty creator organization", async ({ page }) => {
    const creator = await seedCreator();

    await page.goto(`/admin/creators/${creator.organizationId}?tab=overview`);
    await confirm(page, {
      trigger: tabPanel(page, "overview").getByRole("button", {
        name: "Delete organization",
      }),
      confirm: "Delete organization",
    });

    await expectToast(page, "Organization deleted");
    await expect(page).toHaveURL(/\/admin\/creators$/);

    expect(
      await prisma.organization.findUnique({
        where: { id: creator.organizationId },
      }),
    ).toBeNull();
    expect(
      await prisma.creator.findUnique({ where: { id: creator.creatorId } }),
    ).toBeNull();
  });

  test("disables Delete in the brands row menu for a blocked brand", async ({
    page,
  }) => {
    const brand = await seedBrand();
    const creator = await seedCreator();
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);
    await prisma.campaign.update({
      where: { id: campaign.campaignId },
      data: { status: "active", activatedAt: new Date() },
    });

    await page.goto("/admin/brands");
    await expect(async () => {
      const search = page.getByPlaceholder("Search brands...");
      await search.fill(brand.name);
      await expect(search).toHaveValue(brand.name, { timeout: 1_000 });
    }).toPass();

    const row = page.getByRole("row").filter({ hasText: brand.name });
    await row.getByRole("button", { name: "Open menu" }).click();

    const deleteItem = page.getByRole("menuitem", { name: "Delete brand" });
    await expect(deleteItem).toHaveAttribute("aria-disabled", "true");

    await deleteItem.locator("..").hover();
    await expect(
      page
        .getByRole("tooltip")
        .filter({ hasText: "Has 1 active/completed campaign" }),
    ).toBeVisible();
  });
});
