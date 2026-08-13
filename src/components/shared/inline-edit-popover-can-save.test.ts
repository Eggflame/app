import { describe, expect, it } from "vitest";
import { canSaveInlineEdit } from "./inline-edit-popover-can-save";

describe("canSaveInlineEdit", () => {
  it("is false when the draft is unchanged from the saved value", () => {
    expect(canSaveInlineEdit("Campaign name", "Campaign name")).toBe(false);
  });

  it("is false when the trimmed draft is empty", () => {
    expect(canSaveInlineEdit("Campaign name", "   ")).toBe(false);
    expect(canSaveInlineEdit("Campaign name", "")).toBe(false);
  });

  it("is true once the trimmed draft differs from the saved value", () => {
    expect(canSaveInlineEdit("Campaign name", "New name")).toBe(true);
  });

  it("ignores leading/trailing whitespace when comparing to the saved value", () => {
    expect(canSaveInlineEdit("Campaign name", "  Campaign name  ")).toBe(false);
  });

  it("treats a draft that only adds whitespace to a different value as savable", () => {
    expect(canSaveInlineEdit("Campaign name", "  New name  ")).toBe(true);
  });
});
