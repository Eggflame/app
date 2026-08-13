import { describe, expect, it } from "vitest";
import { stickyFooterVariantClassName } from "./sticky-footer";

describe("stickyFooterVariantClassName", () => {
  it("gives the save variant a thin, flush bar chrome", () => {
    const className = stickyFooterVariantClassName("save");
    expect(className).toContain("border-t");
    expect(className).toContain("bg-background/85");
    expect(className).not.toContain("shadow-md");
    expect(className).not.toContain("rounded-t-xl");
  });

  it("gives the actions variant the same flush bar chrome as save", () => {
    expect(stickyFooterVariantClassName("actions")).toBe(
      stickyFooterVariantClassName("save"),
    );
  });
});
