import { describe, expect, it } from "vitest";
import { badgeVariants } from "./badge-variants";

describe("badgeVariants", () => {
  it("outlines done like running, so their icons line up", () => {
    for (const variant of ["running", "done"] as const) {
      expect(badgeVariants({ variant }).split(" ")).toContain(
        "border-neutral-border",
      );
    }
  });
});
