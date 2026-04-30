import { describe, expect, it } from "vitest";
import { formatSelfBilledLineDescription } from "./line-description";

describe("formatSelfBilledLineDescription", () => {
  it("prefixes the description with the campaign reference", () => {
    const result = formatSelfBilledLineDescription(
      { id: "c1", referenceId: "AMS-2091" },
      { description: "LinkedIn post + carousel" },
    );
    expect(result).toBe("[AMS-2091] LinkedIn post + carousel");
  });

  it("falls back to the campaign id when no referenceId is set", () => {
    const result = formatSelfBilledLineDescription(
      { id: "65f0abc", referenceId: null },
      { description: "Sponsored newsletter" },
    );
    expect(result).toBe("[65f0abc] Sponsored newsletter");
  });

  it("trims whitespace from both reference and description", () => {
    const result = formatSelfBilledLineDescription(
      { id: "c1", referenceId: "  AMS-1  " },
      { description: "  Tweet thread  " },
    );
    expect(result).toBe("[AMS-1] Tweet thread");
  });

  it("falls back when referenceId is undefined", () => {
    const result = formatSelfBilledLineDescription(
      { id: "abc" },
      { description: "Demo" },
    );
    expect(result).toBe("[abc] Demo");
  });
});
