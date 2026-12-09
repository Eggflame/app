/**
 * Shared UI recipes for the browser specs.
 *
 * Tab panels, comboboxes, confirmation dialogs, toasts and the entity-header
 * status badge are all queried through here, so the selector convention is
 * decided once instead of being re-derived per spec file.
 */

import { expect, type Locator, type Page } from "@playwright/test";

/**
 * The id suffix scopes the locator to the requested tab. The `radix-` prefix
 * matches both server-rendered and client-minted ids.
 */
export function tabPanel(page: Page, tab: string): Locator {
  return page.locator(`[id^="radix-"][id$="-content-${tab}"]`);
}

/**
 * React attaches a `__reactFiber$` property to each element it hydrates.
 * `<html>` gets it first, but a Suspense boundary such as a route's
 * `loading.tsx` hydrates later, and a click, focus or fill that lands on its
 * server-rendered controls before then is lost or overwritten. So this waits
 * until every form control carries the property.
 * React also throttles the reveal of streamed Suspense content, so a hidden
 * server copy of the page can sit outside `main` until the deferred reveal
 * runs. Waiting for its streaming nodes to go keeps that copy out of lookups.
 * The `page` fixture in tests/fixtures.ts calls this after every `goto` and
 * `reload`.
 */
export async function waitForHydration(page: Page): Promise<void> {
  await expect(
    page.locator(
      'div[hidden][id^="S:"], template[id^="B:"], template[id^="P:"]',
    ),
  ).toHaveCount(0);
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          [
            document.documentElement,
            ...document.querySelectorAll("input, button, select, textarea"),
          ]
            .filter(
              (element) =>
                !Object.keys(element).some((key) =>
                  key.startsWith("__reactFiber$"),
                ),
            )
            .map((element) => element.outerHTML.slice(0, 120)),
        ),
      { message: "controls React has not hydrated", intervals: [50] },
    )
    .toEqual([]);
}

export function searchInput(page: Page): Locator {
  return page.getByRole("main").getByPlaceholder(/^Search /);
}

export async function filterByName(
  page: Page,
  value: string,
): Promise<Locator> {
  const input = searchInput(page);
  await input.fill(value);
  const row = page
    .getByRole("main")
    .getByRole("row")
    .filter({ hasText: value })
    .first();
  await expect(row).toBeVisible();
  await expect(input).toHaveValue(value);
  return row;
}

export async function openRowMenu(row: Locator): Promise<void> {
  await row.getByRole("button", { name: /^Actions for / }).click();
}

/**
 * Clears a Slate rich-text editor before retyping into it. Callers reach the
 * editor through `page.goto`, which waits for hydration, so the editor is
 * live and a single `ControlOrMeta+a` + `Backspace` pass selects and deletes the whole
 * document. The emptiness check below makes a partial clear fail here
 * instead of leaving stale text for the caller to type after.
 *
 * A field with a placeholder renders a `[data-slate-placeholder]` node in
 * place of an empty document, and its copy lives in the editor's own DOM, so
 * `innerText()` never actually goes blank there, empty or not; "empty" is
 * read off that node's visibility instead. A field with no placeholder never
 * renders that node at all, so "empty" is read off the editor's own text.
 */
export async function clearEditor(
  page: Page,
  editor: Locator,
  options: { hasPlaceholder?: boolean } = {},
): Promise<void> {
  const { hasPlaceholder = true } = options;
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  if (hasPlaceholder) {
    await expect(editor.locator("[data-slate-placeholder]")).toBeVisible();
  } else {
    await expect(editor).toHaveText("");
  }
}

/**
 * Types into a combobox and picks an option. The listbox is portalled out of
 * `scope`, so only the input honours it. Clearing before typing keeps any
 * prefilled query text out of the search.
 */
export async function selectComboboxOption(
  page: Page,
  placeholder: string,
  query: string,
  optionName: RegExp,
  scope: Locator | Page = page,
): Promise<void> {
  const input = scope.getByPlaceholder(placeholder);
  await input.click();
  await input.fill("");
  await input.pressSequentially(query);
  await page.getByRole("option", { name: optionName }).click();
}

export interface ConfirmOptions {
  /** The control that opens the alertdialog. */
  trigger: Locator;
  /** Asserted inside the dialog before confirming, when the copy matters. */
  title?: string;
  /** Accessible name of the button to click inside the dialog. */
  confirm: string | RegExp;
  exact?: boolean;
}

/** Runs the trigger → alertdialog → confirm dance and returns the dialog. */
export async function confirm(
  page: Page,
  { trigger, title, confirm: confirmName, exact = false }: ConfirmOptions,
): Promise<Locator> {
  await trigger.click();
  const dialog = page.getByRole("alertdialog");
  if (title !== undefined) {
    await expect(dialog.getByText(title)).toBeVisible();
  }
  await dialog.getByRole("button", { name: confirmName, exact }).click();
  return dialog;
}

/**
 * Sonner renders each toast as a `[data-sonner-toast]` node in a portal.
 * Scoping to it is what lets specs assert on strings such as "Campaign
 * activated" that also appear in page content, without exact/first guesswork.
 */
export function toast(page: Page, text: string | RegExp): Locator {
  return page.locator("[data-sonner-toast]").filter({ hasText: text }).first();
}

/**
 * Toasts only appear once the server action behind them completes, so this
 * wait doubles as the action's completion barrier. Loaded CI runners can
 * push heavy actions past the 15s expect default, hence the longer timeout.
 */
export async function expectToast(
  page: Page,
  text: string | RegExp,
  options: { timeout?: number } = {},
): Promise<void> {
  await expect(toast(page, text)).toBeVisible({ timeout: 30_000, ...options });
}

/**
 * Clicks `trigger` and resolves once the server action it fires has
 * responded. A toast from an earlier save can still be on screen, so a toast
 * wait alone does not prove the second save ran. Reading the database after
 * this barrier is safe.
 */
export async function clickAndAwaitServerAction(
  page: Page,
  trigger: Locator,
): Promise<void> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === "POST" &&
        candidate.request().headers()["next-action"] !== undefined,
      { timeout: 30_000 },
    ),
    trigger.click(),
  ]);
  await response.finished();
}

/**
 * The single `EntityHeader` status badge on a detail page.
 * Scoped to `main` because during hydration the server-rendered copy of the
 * page still exists outside it, and an unscoped lookup trips strict mode.
 */
export function statusBadge(page: Page): Locator {
  return page.getByRole("main").getByTestId("detail-status");
}

/**
 * A `DetailRow`'s value, by its label. Scoped to `main` for the same reason
 * as `statusBadge`: the server-rendered copy of the page still exists
 * outside it during hydration, and an unscoped `dt` lookup can resolve to
 * two elements.
 */
export function detailRow(page: Page, label: string): Locator {
  return page
    .getByRole("main")
    .locator("dt", { hasText: new RegExp(`^${label}$`) })
    .locator("xpath=following-sibling::dd[1]");
}

/**
 * Invites a creator through the Add creator dialog and returns the
 * organization id the app redirects to. Shared by the specs that need a
 * creator in the invited stage, with the real invite behind it.
 */
export async function addCreatorByEmail(
  page: Page,
  email: string,
): Promise<string> {
  await page.goto("/admin/creators");
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Add creator" }).first().click();
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder("creator@example.com").fill(email);
  await dialog.getByRole("button", { name: "Send invite" }).click();
  await expect(page).toHaveURL(/\/admin\/creators\/[0-9a-f]{24}$/, {
    timeout: 30_000,
  });
  return page.url().split("/").pop() as string;
}
