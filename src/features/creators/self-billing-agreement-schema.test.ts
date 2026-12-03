import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Creator.selfBillingAgreedAt", () => {
  it("has no database default, so only an explicit acceptance stamps it", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const line = schema
      .split("\n")
      .find((row) => row.trim().startsWith("selfBillingAgreedAt"));

    expect(line).toBeDefined();
    expect(line).not.toContain("@default");
  });
});
