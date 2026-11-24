import { describe, expect, it } from "vitest";
import { campaignEditorPayload } from "./campaign-editor-values";

const values = {
  brief: " Launch brief ",
  internalNotes: "",
  startDate: "2026-11-01",
  endDate: "2026-11-30",
};

describe("campaignEditorPayload", () => {
  it("saves the campaign dates with the brief and notes on an unlocked campaign", () => {
    expect(campaignEditorPayload(values, false)).toEqual({
      brief: "Launch brief",
      internalNotes: null,
      startDate: "2026-11-01",
      endDate: "2026-11-30",
    });
  });

  it("clears a date the admin emptied", () => {
    expect(
      campaignEditorPayload({ ...values, startDate: "", endDate: "" }, false),
    ).toMatchObject({ startDate: null, endDate: null });
  });

  it("sends only the internal notes on a cancelled or archived campaign", () => {
    expect(
      campaignEditorPayload({ ...values, internalNotes: "Note" }, true),
    ).toEqual({ internalNotes: "Note" });
  });
});
