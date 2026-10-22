import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { uniqueSuffix } from "../helpers/seed";
import { expectToast, tabPanel } from "../helpers/ui";
import { BASE_URL } from "../setup/sandbox";

const MAGIC_LINK_PREFIX = "magic-link:";

test("an invited member signs in through the magic link", async ({
  page,
  browser,
}) => {
  const suffix = uniqueSuffix();
  const email = `magic-${suffix}@example.com`;

  await page.goto("/admin/settings?tab=members");
  await tabPanel(page, "members")
    .getByRole("button", { name: "Invite member" })
    .click();

  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("Full name").fill(`Magic Member ${suffix}`);
  await dialog.getByPlaceholder("email@example.com").fill(email);
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  await expectToast(page, "Member invited. Sign-in email sent");

  const verification = await prisma.verification.findFirstOrThrow({
    where: {
      identifier: { startsWith: MAGIC_LINK_PREFIX },
      value: { contains: email },
    },
    orderBy: { createdAt: "desc" },
  });
  const token = verification.identifier.slice(MAGIC_LINK_PREFIX.length);
  const callbackURL = encodeURIComponent("/set-password");
  const link = `${BASE_URL}/api/auth/magic-link/verify?token=${token}&callbackURL=${callbackURL}`;

  const invitee = await browser.newContext();
  const invitePage = await invitee.newPage();
  const response = await invitePage.goto(link);

  expect(response?.status()).toBeLessThan(500);
  await expect(invitePage).toHaveURL(/\/set-password/);
  await expect(
    invitePage.getByPlaceholder("Enter your password", { exact: true }),
  ).toBeVisible();

  const cookies = await invitee.cookies();
  expect(cookies.some((cookie) => cookie.name.endsWith("session_token"))).toBe(
    true,
  );

  await invitee.close();
});
