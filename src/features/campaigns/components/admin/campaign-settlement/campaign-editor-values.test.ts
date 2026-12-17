import { describe, expect, it } from "vitest";
import { campaignEditorPayload } from "./campaign-editor-values";

const values = {
  brief: " Launch brief ",
  internalNotes: "",
  targetDate: "2026-11-01",
  destinationUrl: "https://brand.test/launch",
};

describe("campaignEditorPayload", () => {
  it("saves the target date with the brief and notes on an unlocked campaign", () => {
    expect(campaignEditorPayload(values, false)).toEqual({
      brief: "Launch brief",
      internalNotes: null,
      targetDate: "2026-11-01",
      destinationUrl: "https://brand.test/launch",
    });
  });

  it("clears the campaign destination when emptied", () => {
    expect(
      campaignEditorPayload({ ...values, destinationUrl: "" }, false),
    ).toMatchObject({ destinationUrl: null });
  });

  it("clears the target date when emptied", () => {
    expect(
      campaignEditorPayload({ ...values, targetDate: "" }, false),
    ).toMatchObject({ targetDate: null });
  });

  it("sends only the internal notes on a cancelled or archived campaign", () => {
    expect(
      campaignEditorPayload({ ...values, internalNotes: "Note" }, true),
    ).toEqual({ internalNotes: "Note" });
  });
});
