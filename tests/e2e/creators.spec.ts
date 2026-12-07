import { STRIPE_ROUTES } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedCreator, uniqueSuffix } from "../helpers/seed";
import { addCreatorByEmail, statusBadge } from "../helpers/ui";

test.describe("adding a creator by email", () => {
  test("creates the owner, organization and creator, and sends the invite", async ({
    page,
    stripe,
  }) => {
    const email = `creator-owner-${uniqueSuffix()}@example.com`;
    const createAccountCalls = await stripe.requestCount(
      STRIPE_ROUTES.createAccount,
    );

    const organizationId = await addCreatorByEmail(page, email);

    const user = await prisma.user.findUniqueOrThrow({
      where: { email },
      include: { accounts: { where: { providerId: "credential" } } },
    });
    expect(user.role).toBe("user");
    expect(user.accounts).toHaveLength(0);

    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      include: { members: true },
    });
    expect(organization.name).toBe(email);
    expect(organization.members).toContainEqual(
      expect.objectContaining({ userId: user.id, role: "owner" }),
    );

    const creator = await prisma.creator.findUniqueOrThrow({
      where: { organizationId },
      include: { channels: true },
    });
    expect(creator.stripeAccountId).toBeNull();
    expect(creator.channels).toHaveLength(0);
    expect(await stripe.requestCount(STRIPE_ROUTES.createAccount)).toBe(
      createAccountCalls,
    );

    const invitation = await prisma.verification.findFirst({
      where: { value: { contains: `"email":"${email}"` } },
    });
    expect(invitation).not.toBeNull();

    await expect(statusBadge(page)).toHaveText("Invited");
    await expect(
      page.getByRole("button", { name: "Resend invite" }),
    ).toBeVisible();
    await expect(page.getByRole("main")).toContainText(email);
  });
});

test.describe("expired invitation", () => {
  test("a bad magic link lands on the expired page and can request a new link", async ({
    page,
  }) => {
    const email = `expired-owner-${uniqueSuffix()}@example.com`;
    await prisma.user.create({
      data: {
        email,
        name: email,
        role: "user",
      },
    });

    const errorCallbackURL = `/invitation-expired?email=${encodeURIComponent(email)}`;
    await page.goto(
      `/api/auth/magic-link/verify?token=bogus&callbackURL=${encodeURIComponent("/set-password")}&errorCallbackURL=${encodeURIComponent(errorCallbackURL)}`,
    );

    await expect(page).toHaveURL(/\/invitation-expired\?/);
    await expect(page.getByText("This invitation has expired")).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();

    await page.getByRole("button", { name: "Email me a new link" }).click();
    await expect(
      page.getByText("New link sent. Check your email."),
    ).toBeVisible();

    const invitation = await prisma.verification.findFirst({
      where: { value: { contains: `"email":"${email}"` } },
    });
    expect(invitation).not.toBeNull();

    await expect(page.getByRole("link", { name: /Log in/ })).toHaveAttribute(
      "href",
      "/login",
    );
  });
});

test("the channel editor keeps the handle field usable on a phone", async ({
  page,
}) => {
  const creator = await seedCreator();
  await page.goto(`/admin/creators/${creator.organizationId}`);
  const handle = page.getByRole("textbox", { name: "Handle or URL" });

  for (const width of [375, 440]) {
    await page.setViewportSize({ width, height: 812 });
    await expect(handle).toBeVisible();
    expect((await handle.boundingBox())?.width).toBeGreaterThanOrEqual(100);
  }
});
