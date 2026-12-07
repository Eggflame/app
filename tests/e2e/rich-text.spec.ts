import type { Locator, Page } from "@playwright/test";
import type { FakeStripeClient } from "../fakes";
import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { seedBrand, seedPayoutScenario, uniqueSuffix } from "../helpers/seed";
import { clearEditor, expectToast, selectComboboxOption } from "../helpers/ui";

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

function notesEditor(page: Page): Locator {
  return page
    .getByRole("heading", { name: "Internal notes", exact: true })
    .locator("xpath=ancestor::section[1]")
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
    stripe,
  }) => {
    const brand = await seedBrand({
      stripeCustomerId: await stripe.seedCustomer(),
    });
    const name = `E2E Rich Brief ${uniqueSuffix()}`;

    await page.goto("/admin/campaigns/new");

    const brief = fieldEditor(page, "Brief");
    await clearEditor(page, brief);
    await page.keyboard.type("## Goals");
    // Only a live editor converts the markdown shortcut into a heading.
    await expect(
      brief.getByRole("heading", { level: 2, name: "Goals" }),
    ).toBeVisible();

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
    test("mounts the save bar only while dirty and persists the note on save", async ({
      page,
      stripe,
    }) => {
      const campaign = await seedNotesCampaign(stripe);
      await page.goto(`/admin/campaigns/${campaign.campaignId}`);
      await expect(
        page.getByRole("heading", { name: "Internal notes", exact: true }),
      ).toBeVisible();
      await expect(
        page
          .getByRole("main")
          .getByRole("button", { name: "Edit", exact: true }),
      ).toBeHidden();

      const saveButton = page.getByRole("button", { name: "Save changes" });
      await expect(saveButton).toBeHidden();

      const noteText = `Great creator, low overhead ${uniqueSuffix()}`;
      await clearEditor(page, notesEditor(page));
      await page.keyboard.type(noteText);
      await expect(saveButton).toBeVisible();
      await expect(page.getByText("You have unsaved changes")).toBeVisible();
      await expect(saveButton).toBeEnabled();

      await saveButton.click();
      await expectToast(page, "Changes saved");

      const updated = await prisma.campaign.findUniqueOrThrow({
        where: { id: campaign.campaignId },
      });
      expect(updated.internalNotes).toBe(noteText);

      // A clean form unmounts the save bar; the note stays in the editor.
      await expect(saveButton).toBeHidden();
      await expect(notesEditor(page)).toContainText(noteText);

      await page.reload();
      await expect(notesEditor(page)).toContainText(noteText);
      await expect(saveButton).toBeHidden();
    });
  });

  test.describe("draft restore banner", () => {
    test("offers to restore an unsaved brief draft after a reload", async ({
      page,
    }) => {
      const draftText = `Unsaved brief draft ${uniqueSuffix()}`;

      await page.goto("/admin/campaigns/new");
      const brief = fieldEditor(page, "Brief");
      await clearEditor(page, brief);
      await page.keyboard.type(draftText);
      // The draft write is debounced 500ms, so wait for it to land before
      // the reload.
      await expect.poll(() => readBriefDraft(page)).toContain(draftText);
      await page.reload();

      const banner = draftBanner(page);
      await expect(banner).toBeVisible();

      await banner.getByRole("button", { name: "Restore" }).click();

      await expect(banner).toBeHidden();
      await expect(fieldEditor(page, "Brief")).toContainText(draftText);
    });
  });

  test.describe("keyboard and names", () => {
    test("Tab passes through the brief and every toolbar control has a name", async ({
      page,
    }) => {
      await page.goto("/admin/campaigns/new");
      const brief = page.getByRole("textbox", { name: "Brief" });
      await expect(brief).toBeVisible();

      await page.getByLabel("Campaign name").focus();
      await page.keyboard.press("Tab");
      await expect(brief).toBeFocused();

      const toolbar = page.getByRole("toolbar");
      await expect(toolbar.getByRole("radio", { name: "Bold" })).toBeVisible();
      const controls = toolbar.locator("button");
      await expect(controls).not.toHaveCount(0);
      for (const control of await controls.all()) {
        await expect(control).toHaveAccessibleName(/\S/);
      }

      await page.keyboard.press("Tab");
      await expect(page.getByLabel("Reference")).toBeFocused();

      await page.keyboard.press("Shift+Tab");
      await expect(brief).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(toolbar.locator(":focus")).toHaveCount(1);
      await page.keyboard.press("Shift+Tab");
      await expect(page.getByLabel("Campaign name")).toBeFocused();
    });

    test("Tab indents only inside a list, and Escape then Tab leaves", async ({
      page,
    }) => {
      await page.goto("/admin/campaigns/new");
      const brief = page.getByRole("textbox", { name: "Brief" });
      await clearEditor(page, brief);
      await page.keyboard.type("* first");
      await page.keyboard.press("Enter");
      await page.keyboard.type("second");
      await page.keyboard.press("Tab");
      await expect(brief).toBeFocused();
      const indentOf = (text: string) =>
        brief
          .getByText(text)
          .evaluate((node) =>
            Number.parseFloat(
              getComputedStyle(
                node.closest("[data-slate-node='element']") ?? node,
              ).marginLeft,
            ),
          );
      await expect
        .poll(() => indentOf("second"))
        .toBeGreaterThan(await indentOf("first"));

      await page.keyboard.press("Escape");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("Shift+Tab");
      await expect(brief).toBeFocused();
      await expect.poll(() => indentOf("second")).toBe(await indentOf("first"));

      await page.keyboard.press("Escape");
      await page.keyboard.press("Tab");
      await expect(page.getByLabel("Reference")).toBeFocused();
    });

    test("names the notes editor by its label on the brand page", async ({
      page,
      stripe,
    }) => {
      const brand = await seedBrand({
        stripeCustomerId: await stripe.seedCustomer(),
      });
      await page.goto(`/admin/brands/${brand.organizationId}`);
      await expect(
        page.getByRole("textbox", { name: "Internal notes" }),
      ).toBeVisible();
    });
  });
});
