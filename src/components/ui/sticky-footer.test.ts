import { describe, expect, it } from "vitest";
import { stickyFooterVariantClassName } from "./sticky-footer";

describe("stickyFooterVariantClassName", () => {
  it("gives the save variant a thin, transient bar chrome", () => {
    const className = stickyFooterVariantClassName("save");
    expect(className).toContain("border-t");
    expect(className).toContain("bg-background/85");
    expect(className).not.toContain("shadow-md");
    expect(className).not.toContain("rounded-t-xl");
  });

  it("gives the actions variant a heavier bordered panel chrome", () => {
    const className = stickyFooterVariantClassName("actions");
    expect(className).toContain("rounded-t-xl");
    expect(className).toContain("shadow-md");
    expect(className).toContain("bg-card");
  });

  it("keeps the two variants visually distinct", () => {
    expect(stickyFooterVariantClassName("save")).not.toBe(
      stickyFooterVariantClassName("actions"),
    );
  });
});
