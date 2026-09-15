import { STRIPE_ROUTES } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedCreator, uniqueSuffix } from "../helpers/seed";
import {
  clearEditor,
  expectToast,
  selectComboboxOption,
  settle,
} from "../helpers/ui";

test.describe("creator creation and onboarding", () => {
  test("creates a creator with a channel and a v2 core account", async ({
    page,
    stripe,
  }) => {
    const suffix = uniqueSuffix();
    const name = `E2E Creator ${suffix}`;
    const ownerEmail = `creator-owner-${suffix}@example.com`;
    const handle = `@handle-${suffix}`;

    await page.goto("/admin/creators/new");

    const submit = page.getByRole("button", { name: "Create creator" });
    await settle(async () => {
      await page.getByLabel("Creator name").fill(name);
      await page.getByLabel("Owner name").fill("E2E Creator Owner");
      await page.getByLabel("Owner email").fill(ownerEmail);
      await selectComboboxOption(page, "Country", "Germany", /Germany/);
      await page.getByPlaceholder("youtube.com/@handle").fill(handle);
      await expect(submit).toBeEnabled({ timeout: 2_000 });
    });
    await submit.click();

    await expect(page).toHaveURL(/\/admin\/creators\/[0-9a-f]{24}$/, {
      timeout: 30_000,
    });

    const organization = await prisma.organization.findFirstOrThrow({
      where: { name },
    });
    const creator = await prisma.creator.findUniqueOrThrow({
      where: { organizationId: organization.id },
      include: { channels: true },
    });
    expect(creator.stripeAccountId).toMatch(/^acct/);
    expect(creator.taxCountry).toBe("DE");
    expect(creator.channels).toHaveLength(1);
    expect(creator.channels[0]).toMatchObject({
      platform: "youtube",
      handle,
    });

    expect(await stripe.lastRequest(STRIPE_ROUTES.createAccount)).toMatchObject(
      {
        json: {
          contact_email: ownerEmail,
          display_name: name,
          identity: { country: "de" },
          metadata: { organizationId: organization.id },
        },
      },
    );
  });

  test("saves internal notes entered on create and shows them on the overview", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const name = `E2E Creator ${suffix}`;
    const ownerEmail = `creator-owner-${suffix}@example.com`;
    const handle = `@handle-${suffix}`;
    const noteText = `Introduced via referral ${suffix}`;

    await page.goto("/admin/creators/new");

    const submit = page.getByRole("button", { name: "Create creator" });
    await settle(async () => {
      await page.getByLabel("Creator name").fill(name);
      await page.getByLabel("Owner name").fill("E2E Creator Owner");
      await page.getByLabel("Owner email").fill(ownerEmail);
      await selectComboboxOption(page, "Country", "Germany", /Germany/);
      await page.getByPlaceholder("youtube.com/@handle").fill(handle);
      await page.locator("[data-slate-editor]").click();
      await page.keyboard.type(noteText);
      await expect(submit).toBeEnabled({ timeout: 2_000 });
    });
    await submit.click();

    await expect(page).toHaveURL(/\/admin\/creators\/[0-9a-f]{24}$/, {
      timeout: 30_000,
    });

    await expect(page.locator("[data-slate-editor]:visible")).toContainText(
      noteText,
    );

    const organization = await prisma.organization.findFirstOrThrow({
      where: { name },
    });
    expect(organization.internalNotes).toBe(noteText);
  });

  test("extracts a handle from a pasted YouTube URL", async ({ page }) => {
    const suffix = uniqueSuffix();
    const name = `E2E Creator ${suffix}`;
    const ownerEmail = `creator-owner-${suffix}@example.com`;
    const handleField = page.getByPlaceholder("youtube.com/@handle");

    await page.goto("/admin/creators/new");

    const submit = page.getByRole("button", { name: "Create creator" });
    await settle(async () => {
      await page.getByLabel("Creator name").fill(name);
      await page.getByLabel("Owner name").fill("E2E Creator Owner");
      await page.getByLabel("Owner email").fill(ownerEmail);
      await selectComboboxOption(page, "Country", "Germany", /Germany/);
      await handleField.fill(`https://www.youtube.com/@arjancodes-${suffix}`);
      await handleField.blur();
      await expect(handleField).toHaveValue(`@arjancodes-${suffix}`);
      await expect(submit).toBeEnabled({ timeout: 2_000 });
    });
    await submit.click();

    await expect(page).toHaveURL(/\/admin\/creators\/[0-9a-f]{24}$/, {
      timeout: 30_000,
    });

    const organization = await prisma.organization.findFirstOrThrow({
      where: { name },
    });
    const creator = await prisma.creator.findUniqueOrThrow({
      where: { organizationId: organization.id },
      include: { channels: true },
    });
    expect(creator.channels).toHaveLength(1);
    expect(creator.channels[0]).toMatchObject({
      platform: "youtube",
      handle: `@arjancodes-${suffix}`,
      url: `https://youtube.com/@arjancodes-${suffix}`,
    });
  });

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
      await clearEditor(page, editor, { hasPlaceholder: false });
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
