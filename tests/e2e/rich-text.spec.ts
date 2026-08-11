import type { Locator, Page } from "@playwright/test";
import type { FakeStripeClient } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedBrand, seedPayoutScenario, uniqueSuffix } from "../helpers/seed";
import { expectToast, selectComboboxOption, settle } from "../helpers/ui";

/** Clears the focused editor so a `settle` retry starts from a blank slate. */
async function clearFocusedEditor(page: Page): Promise<void> {
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
}

const BRIEF_DRAFT_KEY = "eggflame:draft:campaign:new:brief";

function readBriefDraft(page: Page): Promise<string | null> {
  return page.evaluate(
    (key) => window.localStorage.getItem(key),
    BRIEF_DRAFT_KEY,
  );
}

/**
 * The `Field` wrapper renders `role="group"`, and the rich-text editor sits
 * beside its `FieldLabel` inside that group, so scoping by the label text
 * disambiguates a page with more than one editor (e.g. Brief and Internal
 * notes on the same campaign detail page).
 */
function fieldEditor(page: Page, label: string): Locator {
  return page
    .getByRole("group")
    .filter({ hasText: label })
    .locator("[data-slate-editor]");
}

/**
 * On the active campaign page, Brief and Internal notes are two editors in
 * one combined form section with a shared Save/Cancel row, so the notes
 * editor is found via the wrapper that holds the "Internal notes" label.
 */
function notesSection(page: Page): Locator {
  return page.locator("section").filter({ hasText: "Internal notes" });
}

function notesEditor(page: Page): Locator {
  return page
    .getByRole("heading", { name: "Internal notes" })
    .locator("xpath=..")
    .locator("[data-slate-editor]");
}

/**
 * The draft banner and the page-level "Discard" button (in the sticky form
 * footer) share the word "Discard", so the banner is located by walking up
 * from its unique copy rather than by button text.
 */
function draftBanner(page: Page): Locator {
  return page
    .getByText("You have an unsaved draft from earlier.", { exact: true })
    .locator("xpath=../..");
}

/**
 * An *active* campaign, because the combined brief/notes form only exists on
 * the active campaign page (drafts edit notes through the main edit form).
 * Seeded with a non-empty brief: when both editors start out empty they
 * resolve to the exact same shared placeholder value object (see codec.ts's
 * module-level EMPTY_VALUE), which corrupts Slate's internal node/path
 * bookkeeping and crashes the page. Giving the campaign a brief keeps that
 * unrelated crash out of these notes-focused tests.
 */
async function seedNotesCampaign(stripe: FakeStripeClient) {
  const scenario = await seedPayoutScenario(stripe);
  await prisma.campaign.update({
    where: { id: scenario.campaign.campaignId },
    data: { brief: "Existing campaign brief." },
  });
  return scenario.campaign;
}

test.describe("rich text editor", () => {
  test("creates a campaign with a rich brief that renders as structured content", async ({
    page,
  }) => {
    const brand = await seedBrand();
    const name = `E2E Rich Brief ${uniqueSuffix()}`;

    await page.goto("/admin/campaigns/new");

    const brief = fieldEditor(page, "Brief");
    await settle(async () => {
      await brief.click();
      await clearFocusedEditor(page);
      await page.keyboard.type("## Goals");
      // Only a live editor converts the markdown shortcut into a heading.
      await expect(
        brief.getByRole("heading", { level: 2, name: "Goals" }),
      ).toBeVisible({ timeout: 2_000 });
    });

    await page.keyboard.press("Enter");
    await page.keyboard.type("- reach");
    await page.getByLabel("Campaign name").fill(name);
    await selectComboboxOption(
      page,
      "Select a brand…",
      brand.name,
      new RegExp(brand.name),
    );

    const saveDraft = page.getByRole("button", { name: "Save draft" });
    await expect(saveDraft).toBeEnabled();
    await saveDraft.click();
    await expect(page).toHaveURL(/\/admin\/campaigns\/[0-9a-f]{24}$/, {
      timeout: 30_000,
    });

    const savedBrief = fieldEditor(page, "Brief");
    await expect(
      savedBrief.getByRole("heading", { level: 2, name: "Goals" }),
    ).toBeVisible();
    await expect(
      savedBrief.getByRole("listitem").filter({ hasText: "reach" }),
    ).toBeVisible();
  });

  test.describe("internal notes", () => {
    test("shows Save/Cancel only while dirty and persists the note on save", async ({
      page,
      stripe,
    }) => {
      const campaign = await seedNotesCampaign(stripe);
      await page.goto(`/admin/campaigns/${campaign.campaignId}`);
      await expect(
        page.getByRole("heading", { name: "Internal notes" }),
      ).toBeVisible();

      const notes = notesSection(page);
      const saveButton = notes.getByRole("button", {
        name: "Save",
        exact: true,
      });
      const cancelButton = notes.getByRole("button", { name: "Cancel" });

      await expect(saveButton).toBeHidden();
      await expect(cancelButton).toBeHidden();

      const noteText = `Great creator, low overhead ${uniqueSuffix()}`;
      await settle(async () => {
        await notesEditor(page).click();
        await clearFocusedEditor(page);
        await page.keyboard.type(noteText);
        await expect(saveButton).toBeVisible({ timeout: 2_000 });
      });
      await expect(cancelButton).toBeVisible();

      await saveButton.click();
      await expectToast(page, "Campaign updated");

      const updated = await prisma.campaign.findUniqueOrThrow({
        where: { id: campaign.campaignId },
      });
      expect(updated.internalNotes).toBe(noteText);

      await page.reload();
      await expect(
        page.getByRole("heading", { name: "Internal notes" }),
      ).toBeVisible();
      const reloaded = notesSection(page);
      // Scoped to the editor with toContainText: right after reload,
      // hydration briefly leaves two copies of the slate content in the
      // DOM, and a getByText assertion trips strict mode on the duplicate.
      await expect(notesEditor(page)).toContainText(noteText);
      await expect(
        reloaded.getByRole("button", { name: "Save", exact: true }),
      ).toBeHidden();
      await expect(
        reloaded.getByRole("button", { name: "Cancel" }),
      ).toBeHidden();
    });

    test("cancel resets the editor to the last saved content", async ({
      page,
      stripe,
    }) => {
      const campaign = await seedNotesCampaign(stripe);
      await page.goto(`/admin/campaigns/${campaign.campaignId}`);
      await expect(
        page.getByRole("heading", { name: "Internal notes" }),
      ).toBeVisible();

      const discardedText = `Draft thought that should not persist ${uniqueSuffix()}`;
      const notes = notesSection(page);
      await settle(async () => {
        await notesEditor(page).click();
        await clearFocusedEditor(page);
        await page.keyboard.type(discardedText);
        await expect(notes.getByRole("button", { name: "Cancel" })).toBeVisible(
          { timeout: 2_000 },
        );
      });
      await notes.getByRole("button", { name: "Cancel" }).click();

      await expect(
        notes.getByRole("button", { name: "Save", exact: true }),
      ).toBeHidden();
      await expect(notes.getByRole("button", { name: "Cancel" })).toBeHidden();
      await expect(notes.getByText(discardedText)).toBeHidden();
      await expect(
        notes.getByText("Add a note (only visible to admins)"),
      ).toBeVisible();

      const unchanged = await prisma.campaign.findUniqueOrThrow({
        where: { id: campaign.campaignId },
      });
      expect(unchanged.internalNotes).toBeNull();
    });
  });

  test.describe("draft restore banner", () => {
    test("offers to restore an unsaved brief draft after a reload", async ({
      page,
    }) => {
      const draftText = `Unsaved brief draft ${uniqueSuffix()}`;

      await page.goto("/admin/campaigns/new");
      const brief = fieldEditor(page, "Brief");
      await settle(async () => {
        await brief.click();
        await clearFocusedEditor(page);
        await page.keyboard.type(draftText);
        // The draft write is debounced 500ms and only a live editor performs
        // it, so its arrival proves hydration and makes the reload safe.
        await expect
          .poll(() => readBriefDraft(page), { timeout: 2_500 })
          .toContain(draftText);
      });
      await page.reload();

      const banner = draftBanner(page);
      await expect(banner).toBeVisible();

      await banner.getByRole("button", { name: "Restore" }).click();

      await expect(banner).toBeHidden();
      await expect(fieldEditor(page, "Brief")).toContainText(draftText);
    });

    test("discard clears the draft and it does not reappear on reload", async ({
      page,
    }) => {
      const draftText = `Unsaved brief draft ${uniqueSuffix()}`;

      await page.goto("/admin/campaigns/new");
      const brief = fieldEditor(page, "Brief");
      await settle(async () => {
        await brief.click();
        await clearFocusedEditor(page);
        await page.keyboard.type(draftText);
        await expect
          .poll(() => readBriefDraft(page), { timeout: 2_500 })
          .toContain(draftText);
      });
      await page.reload();

      const banner = draftBanner(page);
      await expect(banner).toBeVisible();

      await banner.getByRole("button", { name: "Discard" }).click();
      await expect(banner).toBeHidden();

      await page.reload();
      await expect(
        page.getByText("You have an unsaved draft from earlier."),
      ).toBeHidden();
    });
  });
});
