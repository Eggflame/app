import { describe, expect, it } from "vitest";
import { cn, getInitials } from "@/lib/utils";

describe("getInitials", () => {
  it("returns an empty string for an empty or whitespace-only name", () => {
    expect(getInitials("")).toBe("");
    expect(getInitials("   ")).toBe("");
  });

  it("returns a single letter for a one-word name", () => {
    expect(getInitials("Ada")).toBe("A");
    expect(getInitials("cher")).toBe("C");
  });

  it("uppercases both initials of a two-word name", () => {
    expect(getInitials("ada lovelace")).toBe("AL");
  });

  it("takes only the first two words of a longer name", () => {
    expect(getInitials("Ada Byron King Lovelace")).toBe("AB");
  });

  it("trims and collapses runs of whitespace", () => {
    expect(getInitials("  Ada   Lovelace  ")).toBe("AL");
    expect(getInitials("Ada\tLovelace")).toBe("AL");
    expect(getInitials("Ada\nLovelace")).toBe("AL");
  });

  it("uses the first character even when it is not a letter", () => {
    expect(getInitials("42 Labs")).toBe("4L");
  });
});

describe("cn", () => {
  it("keeps a named text size next to a text colour", () => {
    expect(cn("text-small", "text-muted-foreground")).toBe(
      "text-small text-muted-foreground",
    );
    expect(cn("text-sm", "text-micro")).toBe("text-micro");
  });
});
