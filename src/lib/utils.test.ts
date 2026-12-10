import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("cn", () => {
  it("keeps a named text size next to a text colour", () => {
    expect(cn("text-small", "text-muted-foreground")).toBe(
      "text-small text-muted-foreground",
    );
    expect(cn("text-sm", "text-micro")).toBe("text-micro");
  });
});
