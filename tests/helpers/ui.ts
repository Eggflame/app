/**
 * Shared UI recipes for the browser specs.
 *
 * Tab panels, comboboxes, confirmation dialogs, toasts and the entity-header
 * status badge are all queried through here, so the selector convention is
 * decided once instead of being re-derived per spec file.
 */

import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Radix mints the tab panel id at hydration time, so matching on the suffix
 * both scopes to the requested tab and waits for the client component to
 * mount.
 */
export function tabPanel(page: Page, tab: string): Locator {
  return page.locator(`[id^="radix-_r_"][id$="-content-${tab}"]`);
}

/**
 * Retries a first-interaction block until its own assertions pass. On a cold
 * page Playwright can outrace hydration: values land in the server-rendered
 * DOM, then React mounts and replaces them with empty client state, so
 * disabled-until-valid buttons never enable. Hydration happens once per page
 * load, which makes the block converge on the second attempt at worst. End
 * the block with an assertion that proves the app registered the input, and
 * give it a short timeout so a lost race retries quickly.
 */
export async function settle(block: () => Promise<void>): Promise<void> {
  await expect(block).toPass();
}

/**
 * Clears a Slate rich-text editor before retyping into it. A single
 * `ControlOrMeta+a` + `Backspace` pass can leave content behind: Slate does
 * not always select the whole document on the first press, especially right
 * after a page just hydrated. Repeating the pass until the editor is empty
 * keeps this safe to call from inside a `settle` retry, where a partial
 * clear would otherwise leave stale text for the next attempt to type after.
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
  const placeholder = editor.locator("[data-slate-placeholder]");
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
    // A short per-attempt timeout keeps a failed clear cheap, so the outer
    // toPass can press ControlOrMeta+a/Backspace again well within its own
    // budget instead of spending it all waiting out one attempt.
    if (hasPlaceholder) {
      await expect(placeholder).toBeVisible({ timeout: 300 });
    } else {
      await expect(editor).toHaveText("", { timeout: 300 });
    }
  }).toPass({ timeout: 5_000 });
}

/**
 * Types into a combobox and picks an option. The listbox is portalled out of
 * `scope`, so only the input honours it. Clearing before typing and the short
 * option timeout keep the helper re-runnable inside `settle`: a pre-hydration
 * click never opens the popup, and stale query text must not accumulate.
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
  await page
    .getByRole("option", { name: optionName })
    .click({ timeout: 5_000 });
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
