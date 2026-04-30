import { describe, expect, it } from "vitest";
import { cn, getInitials } from "@/lib/utils";

describe("canary: vitest infra", () => {
  it("runs and resolves path aliases", () => {
    expect(cn("a", "b")).toContain("a");
    expect(getInitials("Ada Lovelace")).toBe("AL");
  });
});
