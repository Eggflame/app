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
});
