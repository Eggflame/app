import { describe, expect, it } from "vitest";
import { cn, getInitials } from "@/lib/utils";

describe("canary: vitest infra", () => {
  it("runs and resolves path aliases", () => {
    expect(cn("a", "b")).toContain("a");
    expect(getInitials("Ada Lovelace")).toBe("AL");
  });
});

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
  it("joins class names", () => {
    expect(cn("px-2", "py-1")).toBe("px-2 py-1");
  });

  it("drops falsy values", () => {
    expect(cn("px-2", false, null, undefined, "")).toBe("px-2");
  });

  it("supports conditional object and array syntax", () => {
    expect(cn({ "text-sm": true, hidden: false }, ["font-bold"])).toBe(
      "text-sm font-bold",
    );
  });

  it("lets the last conflicting tailwind class win", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
    expect(cn("text-sm text-lg")).toBe("text-lg");
  });

  it("keeps non-conflicting classes from different groups", () => {
    expect(cn("px-2", "text-sm")).toBe("px-2 text-sm");
  });

  it("returns an empty string when given nothing", () => {
    expect(cn()).toBe("");
  });
});
