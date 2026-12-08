import { expect, test } from "../fixtures";
import { brandUserContext, seedBrandPortal } from "../helpers/brand-app";
import { prisma } from "../helpers/db";
import { uniqueSuffix } from "../helpers/seed";
import { confirm, expectToast, waitForHydration } from "../helpers/ui";
import { BASE_URL, CONTEXT_OPTIONS } from "../setup/sandbox";

const MAGIC_LINK_PREFIX = "magic-link:";
const TEAMMATE_PASSWORD = "Teammate-Pass1!";

test.describe("team management", () => {
  test("a brand member invites, cancels, accepts via magic link, removes, and re-invites a teammate", async ({
    browser,
  }) => {
    const portal = await seedBrandPortal();
    const suffix = uniqueSuffix();
    const teammateEmail = `teammate-${suffix}@example.com`;

    const ownerContext = await brandUserContext(browser, portal.user.email);
    const page = await ownerContext.newPage();

    await page.goto("/brand/settings");
    await waitForHydration(page);

    const main = page.getByRole("main");
    const emailInput = main.getByLabel("Invite teammate");
    const sendButton = main.getByRole("button", { name: "Send invite" });

    await emailInput.fill(teammateEmail);
    await sendButton.click();
    await expectToast(page, "Invitation sent");

    const row = main.getByRole("listitem").filter({ hasText: teammateEmail });
    await expect(row).toBeVisible();
    await expect(row.getByText(/^invited$/i)).toBeVisible();

    await emailInput.fill(teammateEmail);
    await sendButton.click();
    await expectToast(page, "An account with this email already exists.");

    await confirm(page, {
      trigger: row.getByRole("button", { name: "Cancel" }),
      title: "Cancel invitation?",
      confirm: "Cancel invitation",
    });
    await expectToast(page, "Invitation cancelled");
    await expect(row).toHaveCount(0);
    expect(
      await prisma.user.findUnique({ where: { email: teammateEmail } }),
    ).toBeNull();

    await emailInput.fill(teammateEmail);
    await sendButton.click();
    await expectToast(page, "Invitation sent");
    await expect(row).toBeVisible();

    const invitedUser = await prisma.user.findUniqueOrThrow({
      where: { email: teammateEmail },
    });
    const verification = await prisma.verification.findFirstOrThrow({
      where: {
        identifier: { startsWith: MAGIC_LINK_PREFIX },
        value: { contains: teammateEmail },
      },
      orderBy: { createdAt: "desc" },
    });
    const token = verification.identifier.slice(MAGIC_LINK_PREFIX.length);
    const callbackURL = encodeURIComponent("/set-password");
    const link = `${BASE_URL}/api/auth/magic-link/verify?token=${token}&callbackURL=${callbackURL}`;

    const inviteeContext = await browser.newContext(CONTEXT_OPTIONS);
    const inviteePage = await inviteeContext.newPage();
    await inviteePage.goto(link);
    await expect(inviteePage).toHaveURL(/\/set-password/);
    await waitForHydration(inviteePage);

    await inviteePage
      .getByPlaceholder("Enter your password", { exact: true })
      .fill(TEAMMATE_PASSWORD);
    await inviteePage
      .getByPlaceholder("Re-enter your password", { exact: true })
      .fill(TEAMMATE_PASSWORD);
    await inviteePage.getByRole("button", { name: "Set Password" }).click();

    await expect(inviteePage).toHaveURL(/\/brand$/, { timeout: 15_000 });
    await waitForHydration(inviteePage);
    await expect(
      inviteePage.getByRole("main").getByText(portal.campaignName),
    ).toBeVisible();
    await inviteeContext.close();

    await page.reload();
    await waitForHydration(page);
    await expect(row).toBeVisible();
    await expect(row.getByText(/^invited$/i)).toHaveCount(0);

    await confirm(page, {
      trigger: row.getByRole("button", { name: "Remove" }),
      title: "Remove member?",
      confirm: "Remove member",
    });
    await expectToast(page, "Member removed");
    await expect(row).toHaveCount(0);

    expect(
      await prisma.user.findUnique({ where: { id: invitedUser.id } }),
    ).toBeNull();
    expect(
      await prisma.member.findFirst({ where: { userId: invitedUser.id } }),
    ).toBeNull();
    expect(
      await prisma.session.findFirst({ where: { userId: invitedUser.id } }),
    ).toBeNull();
    expect(
      await prisma.account.findFirst({ where: { userId: invitedUser.id } }),
    ).toBeNull();

    await emailInput.fill(teammateEmail);
    await sendButton.click();
    await expectToast(page, "Invitation sent");
    await expect(row).toBeVisible();

    await ownerContext.close();
  });
});
