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
