import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import {
  seedBrand,
  seedCampaign,
  seedCreator,
  seedCreatorOwner,
  uniqueSuffix,
} from "../helpers/seed";
import {
  addCreatorByEmail,
  confirm,
  expectToast,
  settle,
  tabPanel,
} from "../helpers/ui";
import { ADMIN_EMAIL } from "../setup/sandbox";

function peopleRow(page: Page, text: string) {
  return tabPanel(page, "people").getByRole("row").filter({ hasText: text });
}

async function openEditor(page: Page, row: Locator) {
  const dialog = page.getByRole("dialog");
  await settle(async () => {
    await row.getByRole("cell").first().click();
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  });
  return dialog;
}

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

  test("deletes a user from the people row menu", async ({ page }) => {
    const creator = await seedCreator();
    const owner = await seedCreatorOwner(creator.organizationId);

    await page.goto(`/admin/creators/${creator.organizationId}?tab=people`);
    const row = tabPanel(page, "people")
      .getByRole("row")
      .filter({ hasText: owner.email });
    await expect(row).toBeVisible();

    const menu = page.getByRole("menu");
    await settle(async () => {
      await row.getByRole("button", { name: "Member actions" }).click();
      await expect(menu).toBeVisible({ timeout: 2_000 });
    });

    await confirm(page, {
      trigger: page.getByRole("menuitem", { name: "Delete user" }),
      title: "Delete this user?",
      confirm: "Delete user",
    });
    await expectToast(page, "User deleted");

    expect(
      await prisma.user.findUnique({ where: { id: owner.userId } }),
    ).toBeNull();

    // No reload: the admin layout revalidation must drop the row in place.
    await expect(row).toHaveCount(0);
  });

  test("opens the edit user dialog from a member row", async ({ page }) => {
    const creator = await seedCreator();
    const owner = await seedCreatorOwner(creator.organizationId);

    await page.goto(`/admin/creators/${creator.organizationId}?tab=people`);
    const row = tabPanel(page, "people")
      .getByRole("row")
      .filter({ hasText: owner.email });
    await expect(row).toBeVisible();

    const dialog = page.getByRole("dialog");
    await settle(async () => {
      await row.getByText(owner.email).click();
      await expect(dialog).toBeVisible({ timeout: 2_000 });
    });

    await expect(
      dialog.getByRole("heading", { name: "Edit user" }),
    ).toBeVisible();
    await expect(dialog.getByText("Name", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Email", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Role", { exact: true })).toHaveCount(0);

    const renamed = `Renamed Owner ${uniqueSuffix()}`;
    await dialog.getByPlaceholder("Full name").fill(renamed);
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "User updated");

    // No reload: the admin layout revalidation must refresh the row in place.
    await expect(row.getByText(renamed)).toBeVisible();
  });

  test("changes an invited creator's email and re-sends the invite", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const email = `edit-owner-${suffix}@example.com`;
    const newEmail = `edited-owner-${suffix}@example.com`;
    const organizationId = await addCreatorByEmail(page, email);

    const owner = await prisma.user.findUniqueOrThrow({ where: { email } });

    await page.goto(`/admin/creators/${organizationId}?tab=people`);
    const row = peopleRow(page, email);
    await expect(row).toBeVisible();

    const dialog = await openEditor(page, row);
    await dialog.getByLabel("Email", { exact: true }).fill(newEmail);
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expectToast(page, "User updated");

    // No reload: the admin layout revalidation must refresh the row in place.
    await expect(peopleRow(page, newEmail)).toBeVisible();

    await expect(peopleRow(page, newEmail).getByText(newEmail)).toHaveCount(2);

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: newEmail },
    });
    expect(user.id).toBe(owner.id);
    expect(user.name).toBe(newEmail);

    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    expect(organization.name).toBe(newEmail);

    const invitation = await prisma.verification.findFirst({
      where: { value: { contains: `"email":"${newEmail}"` } },
    });
    expect(invitation).not.toBeNull();
  });

  test("locks the email once a Stripe account exists", async ({
    page,
    stripe,
  }) => {
    const creator = await seedCreator({
      stripeAccountId: await stripe.seedConnectAccount(),
    });
    const owner = await seedCreatorOwner(creator.organizationId);

    await page.goto(`/admin/creators/${creator.organizationId}?tab=people`);
    const row = peopleRow(page, owner.email);
    await expect(row).toBeVisible();

    const dialog = await openEditor(page, row);
    await expect(dialog.getByLabel("Email", { exact: true })).toBeDisabled();
    await expect(
      dialog.getByText("Locked once a payment account exists."),
    ).toBeVisible();
  });

  test("rejects an email that already has an account", async ({ page }) => {
    const creator = await seedCreator();
    const owner = await seedCreatorOwner(creator.organizationId);

    await page.goto(`/admin/creators/${creator.organizationId}?tab=people`);
    const row = peopleRow(page, owner.email);
    await expect(row).toBeVisible();

    const dialog = await openEditor(page, row);
    await dialog.getByLabel("Email", { exact: true }).fill(ADMIN_EMAIL);
    await dialog.getByRole("button", { name: "Save changes" }).click();

    await expect(
      dialog.getByText("An account with this email already exists."),
    ).toBeVisible();
    await expect(dialog).toBeVisible();

    const unchanged = await prisma.user.findUniqueOrThrow({
      where: { id: owner.userId },
    });
    expect(unchanged.email).toBe(owner.email);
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
    await expect(
      deleteItem.getByText("Has 1 active/completed campaign"),
    ).toBeVisible();
  });
});
