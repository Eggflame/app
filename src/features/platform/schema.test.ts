import { describe, expect, it } from "vitest";
import { platformSettingsSchema } from "./schema";

describe("platformSettingsSchema", () => {
  it("requires a non-empty legal name", () => {
    expect(platformSettingsSchema.safeParse({ legalName: "" }).success).toBe(
      false,
    );
    expect(platformSettingsSchema.safeParse({}).success).toBe(false);
  });

  it("rejects an invalid contact email", () => {
    const result = platformSettingsSchema.safeParse({
      legalName: "Eggflame",
      contactEmail: "not-an-email",
    });

    expect(result.success).toBe(false);
  });

  it("accepts an empty string via the .or(z.literal('')) escape hatch", () => {
    const result = platformSettingsSchema.safeParse({
      legalName: "Eggflame",
      contactEmail: "",
    });

    expect(result.success).toBe(true);
    expect(result.data?.contactEmail).toBe("");
  });
});
