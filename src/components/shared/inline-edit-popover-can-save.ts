/** Save is only enabled once the trimmed draft differs from the saved value and isn't empty. */
export function canSaveInlineEdit(value: string, draft: string): boolean {
  const trimmed = draft.trim();
  return trimmed !== "" && trimmed !== value;
}
