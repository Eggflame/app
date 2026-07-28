import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  applySessionCookies,
  type SessionCookie,
  signInAsAdmin,
} from "../helpers/auth";
import {
  prisma,
  seedBrand,
  seedCampaign,
  seedCreator,
  uniqueSuffix,
} from "../helpers/seed";

function tabPanel(page: Page, tab: string): Locator {
  return page.locator(`[id^="radix-_r_"][id$="-content-${tab}"]`);
}

test.describe("members and organization deletion", () => {
  let cookies: SessionCookie[];

  test.beforeAll(async () => {
    cookies = await signInAsAdmin();
  });

  test.beforeEach(async ({ context }) => {
    await applySessionCookies(context, cookies);
  });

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

    await expect(
      page.getByText("Member invited. Sign-in email sent"),
    ).toBeVisible({ timeout: 15_000 });

    const user = await prisma.user.findFirst({ where: { email } });
    expect(user).not.toBeNull();
    expect(user?.name).toBe(name);
    expect(user?.role).toBe("admin");

    const platform = await prisma.platform.findFirstOrThrow();
    const member = await prisma.member.findFirst({
      where: {
        organizationId: platform.organizationId,
        userId: user?.id ?? "",
      },
    });
    expect(member).not.toBeNull();
    expect(member?.role).toBe("member");

    await page.goto("/admin/settings?tab=members");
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

    await row.getByRole("button", { name: "Cancel invitation" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText("Cancel invitation?")).toBeVisible();
    await dialog.getByRole("button", { name: "Keep invitation" }).click();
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

    await page.goto(`/admin/brands/${brand.organizationId}?tab=danger`);
    await tabPanel(page, "danger")
      .getByRole("button", { name: "Delete organization" })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText("Delete this organization?")).toBeVisible();
    await dialog.getByRole("button", { name: "Delete organization" }).click();

    await expect(
      page.getByText(
        "Cannot delete organization: Has 1 active/completed campaign",
      ),
    ).toBeVisible({ timeout: 15_000 });

    expect(
      await prisma.organization.findUnique({
        where: { id: brand.organizationId },
      }),
    ).not.toBeNull();
    expect(
      await prisma.brand.findUnique({ where: { id: brand.brandId } }),
    ).not.toBeNull();
  });

  test("deletes an empty creator organization", async ({ page }) => {
    const creator = await seedCreator();

    await page.goto(`/admin/creators/${creator.organizationId}?tab=danger`);
    await tabPanel(page, "danger")
      .getByRole("button", { name: "Delete organization" })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete organization" })
      .click();

    await expect(page.getByText("Organization deleted")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page).toHaveURL(/\/admin\/creators$/, { timeout: 15_000 });

    expect(
      await prisma.organization.findUnique({
        where: { id: creator.organizationId },
      }),
    ).toBeNull();
    expect(
      await prisma.creator.findUnique({ where: { id: creator.creatorId } }),
    ).toBeNull();
  });
});
