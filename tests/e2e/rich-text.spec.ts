import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import {
  seedBrand,
  seedCampaign,
  seedCreator,
  uniqueSuffix,
} from "../helpers/seed";
import { expectToast, selectComboboxOption } from "../helpers/ui";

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

function notesSection(page: Page): Locator {
  return page.locator("section").filter({ hasText: "Internal notes" });
}

function notesEditor(page: Page): Locator {
  return notesSection(page).locator("[data-slate-editor]");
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
 * Seeds with a non-empty brief. The campaign detail page renders the Brief
 * editor and the Internal notes editor at once, and when both start out
 * empty they resolve to the exact same shared placeholder value object
 * (see codec.ts's module-level EMPTY_VALUE), which corrupts Slate's
 * internal node/path bookkeeping and crashes the page. Giving the campaign
 * a brief keeps that unrelated crash out of these notes-focused tests.
 */
async function seedNotesCampaign() {
  const brand = await seedBrand();
  const creator = await seedCreator();
  return seedCampaign(brand.brandId, [{ creatorId: creator.creatorId }], {
    brief: "Existing campaign brief.",
  });
}

test.describe("rich text editor", () => {
  test("creates a campaign with a rich brief that renders as structured content", async ({
    page,
  }) => {
    const brand = await seedBrand();
    const name = `E2E Rich Brief ${uniqueSuffix()}`;

    await page.goto("/admin/campaigns/new");
    await page.getByLabel("Campaign name").fill(name);

    const brief = fieldEditor(page, "Brief");
    await brief.click();
    await page.keyboard.type("## Goals");
    await page.keyboard.press("Enter");
    await page.keyboard.type("- reach");

    await selectComboboxOption(
      page,
      "Select a brand…",
      brand.name,
      new RegExp(brand.name),
    );

    await page.getByRole("button", { name: "Save draft" }).click();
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
    }) => {
      const campaign = await seedNotesCampaign();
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
      await notesEditor(page).click();
      await page.keyboard.type(noteText);

      await expect(saveButton).toBeVisible();
      await expect(cancelButton).toBeVisible();

      await saveButton.click();
      await expectToast(page, "Internal notes saved");

      const updated = await prisma.campaign.findUniqueOrThrow({
        where: { id: campaign.campaignId },
      });
      expect(updated.internalNotes).toBe(noteText);

      await page.reload();
      await expect(
        page.getByRole("heading", { name: "Internal notes" }),
      ).toBeVisible();
      const reloaded = notesSection(page);
      await expect(reloaded.getByText(noteText)).toBeVisible();
      await expect(
        reloaded.getByRole("button", { name: "Save", exact: true }),
      ).toBeHidden();
      await expect(
        reloaded.getByRole("button", { name: "Cancel" }),
      ).toBeHidden();
    });

    test("cancel resets the editor to the last saved content", async ({
      page,
    }) => {
      const campaign = await seedNotesCampaign();
      await page.goto(`/admin/campaigns/${campaign.campaignId}`);
      await expect(
        page.getByRole("heading", { name: "Internal notes" }),
      ).toBeVisible();

      const discardedText = `Draft thought that should not persist ${uniqueSuffix()}`;
      await notesEditor(page).click();
      await page.keyboard.type(discardedText);

      const notes = notesSection(page);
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
      await fieldEditor(page, "Brief").click();
      await page.keyboard.type(draftText);

      // The draft write to localStorage is debounced 500ms; wait past it
      // before reloading so the write has actually landed.
      await page.waitForTimeout(800);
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
      await fieldEditor(page, "Brief").click();
      await page.keyboard.type(draftText);

      await page.waitForTimeout(800);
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
