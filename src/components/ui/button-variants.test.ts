import { describe, expect, it } from "vitest";
import { buttonVariants } from "./button-variants";

describe("buttonVariants", () => {
  it("sizes the default button from the control height token", () => {
    const classes = buttonVariants();
    expect(classes).toContain("h-(--control-height)");
    expect(classes).toContain("px-3");
    expect(classes).toContain("rounded-md");
    expect(classes).toContain("text-[13px]");
    expect(classes).toContain("font-semibold");
  });

  it("sizes the small button from the small control height token", () => {
    expect(buttonVariants({ size: "sm" })).toContain("h-(--control-height-sm)");
  });

  it("uses the primary hover token, not an alpha fade", () => {
    const classes = buttonVariants({ variant: "default" });
    expect(classes).toContain("hover:bg-primary-hover");
    expect(classes).not.toContain("hover:bg-primary/80");
  });
});
