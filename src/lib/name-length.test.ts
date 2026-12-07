import { describe, expect, it } from "vitest";
import { clampName } from "@/lib/name-length";

describe("clampName", () => {
  it("cuts at the name limit or a smaller one", () => {
    expect(clampName("a".repeat(121))).toBe("a".repeat(120));
    expect(clampName("abcdef", 3)).toBe("abc");
  });

  it("never leaves half an emoji at the cut", () => {
    expect(clampName(`${"a".repeat(119)}😀`)).toBe("a".repeat(119));
  });
});
