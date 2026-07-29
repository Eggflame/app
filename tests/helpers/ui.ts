/**
 * Shared UI recipes for the browser specs.
 *
 * Tab panels, comboboxes, confirmation dialogs, toasts and the detail-header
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
 * Types into a combobox and picks an option. The listbox is portalled out of
 * `scope`, so only the input honours it.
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

export async function expectToast(
  page: Page,
  text: string | RegExp,
  options: { timeout?: number } = {},
): Promise<void> {
  await expect(toast(page, text)).toBeVisible(options);
}

/**
 * The single `DetailHeader` badge on a campaign, invoice or payout page.
 * Scoped to `main` because during hydration the server-rendered copy of the
 * page still exists outside it, and an unscoped lookup trips strict mode.
 */
export function statusBadge(page: Page): Locator {
  return page.getByRole("main").getByTestId("detail-status");
}
