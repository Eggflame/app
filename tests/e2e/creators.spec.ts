import type { Page } from "@playwright/test";
import { STRIPE_ROUTES } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import {
  seedCreator,
  seedCreatorOwner,
  seedCreatorWithVerifiedConnect,
  uniqueSuffix,
} from "../helpers/seed";
import {
  clearEditor,
  expectToast,
  selectComboboxOption,
  settle,
  statusBadge,
} from "../helpers/ui";
import { ADMIN_EMAIL } from "../setup/sandbox";

async function addCreatorByEmail(page: Page, email: string) {
  await page.goto("/admin/creators");
  const dialog = page.getByRole("dialog");
  await settle(async () => {
    await page.getByRole("button", { name: "Add creator" }).first().click();
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  });
  await dialog.getByPlaceholder("creator@example.com").fill(email);
  await dialog.getByRole("button", { name: "Send invite" }).click();
  await expect(page).toHaveURL(/\/admin\/creators\/[0-9a-f]{24}$/, {
    timeout: 30_000,
  });
  return page.url().split("/").pop() as string;
}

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

    await expect(statusBadge(page)).toHaveText("invited");
    await expect(
      page.getByRole("button", { name: "Resend invite" }),
    ).toBeVisible();
    await expect(page.getByRole("main")).toContainText(email);
  });

  test("rejects an email that already has an account", async ({ page }) => {
    await page.goto("/admin/creators");
    const dialog = page.getByRole("dialog");
    await settle(async () => {
      await page.getByRole("button", { name: "Add creator" }).first().click();
      await expect(dialog).toBeVisible({ timeout: 2_000 });
    });
    await dialog.getByPlaceholder("creator@example.com").fill(ADMIN_EMAIL);
    await dialog.getByRole("button", { name: "Send invite" }).click();

    await expect(
      dialog.getByText("An account with this email already exists."),
    ).toBeVisible();
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/creators$/);
  });

  test("resends the invite from the creator detail page", async ({ page }) => {
    const email = `creator-owner-${uniqueSuffix()}@example.com`;
    await addCreatorByEmail(page, email);

    await page.getByRole("button", { name: "Resend invite" }).click();
    await expectToast(page, `Invite sent to ${email}`);

    const invitations = await prisma.verification.count({
      where: { value: { contains: `"email":"${email}"` } },
    });
    expect(invitations).toBe(2);
  });
});

// Hydration can remount the table toolbar right after a fill, wiping the
// value (and briefly double-mounting the input, tripping strict mode). The
// input is controlled by table state, so retry until the value sticks.
async function fillCreatorSearch(page: Page, value: string) {
  await expect(async () => {
    const input = page.getByPlaceholder("Search creators...").first();
    await input.fill(value);
    await expect(input).toHaveValue(value, { timeout: 1_000 });
  }).toPass();
}

test.describe("creator stage", () => {
  test("shows each stage in the list and filters by it", async ({
    page,
    stripe,
  }) => {
    const suffix = uniqueSuffix();
    const invited = await seedCreator({ name: `Stage A ${suffix}` });
    const verified = await seedCreatorWithVerifiedConnect(stripe, {
      name: `Stage B ${suffix}`,
    });
    await seedCreatorOwner(verified.organizationId, { hasPassword: true });

    await page.goto("/admin/creators");
    await fillCreatorSearch(page, suffix);

    const invitedRow = page.getByRole("row", { name: invited.name });
    const verifiedRow = page.getByRole("row", { name: verified.name });
    await expect(invitedRow).toContainText("invited");
    await expect(verifiedRow).toContainText("verified");

    await page
      .getByRole("toolbar")
      .first()
      .getByRole("button", { name: "Stage" })
      .click();
    await page.getByRole("option", { name: "Verified" }).click();

    await expect(verifiedRow).toBeVisible();
    await expect(invitedRow).toHaveCount(0);
  });
});

test.describe("creator overview details", () => {
  test("edits the owner's name and country before a Stripe account exists", async ({
    page,
  }) => {
    const email = `creator-owner-${uniqueSuffix()}@example.com`;
    const organizationId = await addCreatorByEmail(page, email);

    const saveButton = page.getByRole("button", { name: "Save changes" });
    await settle(async () => {
      await page.getByPlaceholder("Full name").fill("Jo Devletters");
      await selectComboboxOption(page, "Country", "Germany", /Germany/);
      await expect(saveButton).toBeEnabled({ timeout: 2_000 });
    });
    await saveButton.click();
    await expectToast(page, "Changes saved");

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.name).toBe("Jo Devletters");
    const creator = await prisma.creator.findUniqueOrThrow({
      where: { organizationId },
    });
    expect(creator.taxCountry).toBe("DE");

    await page.reload();
    const main = page.getByRole("main");
    await expect(main.getByPlaceholder("Full name")).toHaveValue(
      "Jo Devletters",
    );
    await expect(main.getByPlaceholder("Country")).toHaveValue(/Germany/);
  });

  test("locks the country once a Stripe account exists", async ({
    page,
    stripe,
  }) => {
    const creator = await seedCreator({
      stripeAccountId: await stripe.seedConnectAccount(),
    });

    await page.goto(`/admin/creators/${creator.organizationId}`);

    const main = page.getByRole("main");
    await expect(main.getByPlaceholder("Country")).toBeDisabled();
    await expect(
      main.getByText("Stripe owns the country once an account exists."),
    ).toBeVisible();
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

    await settle(async () => {
      await page.getByRole("button", { name: "Email me a new link" }).click();
      await expect(
        page.getByText("New link sent. Check your email."),
      ).toBeVisible({ timeout: 10_000 });
    });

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

test.describe("creator onboarding link", () => {
  test("generates an onboarding link that opens the onboarding page", async ({
    page,
    stripe,
  }) => {
    const accountId = await stripe.seedConnectAccount();
    const creator = await seedCreator({ stripeAccountId: accountId });

    await page.goto(`/admin/creators/${creator.organizationId}`);

    const linkInput = page.locator("input[readonly]");
    await settle(async () => {
      await page.getByRole("button", { name: "Get onboarding link" }).click();
      await expect(linkInput).toBeVisible({ timeout: 5_000 });
    });
    const url = await linkInput.inputValue();
    expect(url).toContain("/stripe/onboarding/");

    await page.goto(url);
    await expect(
      page.getByRole("button", { name: "Set up your payment account" }),
    ).toBeVisible();

    await page.goto(`${url}tampered`);
    await expect(
      page.getByRole("main").getByText("This link isn't valid"),
    ).toBeVisible();
  });
});

test.describe("creator channels", () => {
  test("renders the channel handle as a link to the channel", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const creator = await seedCreator({
      channels: [{ platform: "youtube", handle: `@arjancodes-${suffix}` }],
    });

    await page.goto(`/admin/creators/${creator.organizationId}`);

    const channelLink = page.getByRole("link", { name: "Open channel" });
    await expect(channelLink).toHaveAttribute(
      "href",
      `https://youtube.com/@arjancodes-${suffix}`,
    );
    await expect(channelLink).toHaveAttribute("target", "_blank");
  });
});

test.describe("creator internal notes", () => {
  test("edits and persists internal notes", async ({ page }) => {
    const creator = await seedCreator();
    const noteText = `Slow to respond, ping twice ${uniqueSuffix()}`;

    await page.goto(`/admin/creators/${creator.organizationId}`);

    const editor = page.locator("[data-slate-editor]:visible");
    const saveButton = page.getByRole("button", { name: "Save changes" });
    await settle(async () => {
      await clearEditor(page, editor);
      await page.keyboard.type(noteText);
      await expect(saveButton).toBeEnabled({ timeout: 2_000 });
    });

    await saveButton.click();
    await expectToast(page, "Changes saved");

    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: creator.organizationId },
    });
    expect(organization.internalNotes).toBe(noteText);

    await page.reload();
    await expect(editor).toContainText(noteText);
  });
});
