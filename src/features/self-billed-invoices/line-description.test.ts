import { describe, expect, it } from "vitest";
import { formatSelfBilledLineDescription } from "./line-description";

describe("formatSelfBilledLineDescription", () => {
  it("prefixes the description with the campaign name", () => {
    const result = formatSelfBilledLineDescription(
      { id: "c1", name: "AMS Spring Push" },
      { description: "LinkedIn post + carousel" },
    );
    expect(result).toBe("[AMS Spring Push] LinkedIn post + carousel");
  });

  it("trims whitespace from both name and description", () => {
    const result = formatSelfBilledLineDescription(
      { id: "c1", name: "  AMS-1  " },
      { description: "  Tweet thread  " },
    );
    expect(result).toBe("[AMS-1] Tweet thread");
  });

  it("ignores referenceId entirely, despite the file comment promising it", () => {
    const result = formatSelfBilledLineDescription(
      { id: "c1", referenceId: "PO-4821", name: "AMS Spring Push" },
      { description: "LinkedIn post" },
    );
    expect(result).toBe("[AMS Spring Push] LinkedIn post");
    expect(result).not.toContain("PO-4821");
  });

  it("never falls back to the campaign id, even when referenceId is null", () => {
    const result = formatSelfBilledLineDescription(
      { id: "cmp_abc123", referenceId: null, name: "AMS Spring Push" },
      { description: "LinkedIn post" },
    );
    expect(result).toBe("[AMS Spring Push] LinkedIn post");
    expect(result).not.toContain("cmp_abc123");
  });

  it("emits empty brackets when the campaign name is blank", () => {
    expect(
      formatSelfBilledLineDescription(
        { id: "c1", name: "   " },
        { description: "LinkedIn post" },
      ),
    ).toBe("[] LinkedIn post");
  });

  it("emits a trailing space when the description is blank", () => {
    expect(
      formatSelfBilledLineDescription(
        { id: "c1", name: "AMS" },
        { description: "" },
      ),
    ).toBe("[AMS] ");
  });
});
