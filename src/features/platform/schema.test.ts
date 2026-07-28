import { describe, expect, it } from "vitest";
import { platformSettingsSchema } from "./schema";

describe("platformSettingsSchema", () => {
  it("accepts a legal name on its own - every other field is optional", () => {
    const result = platformSettingsSchema.safeParse({ legalName: "Eggflame" });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ legalName: "Eggflame" });
  });

  it("requires a non-empty legal name", () => {
    expect(platformSettingsSchema.safeParse({ legalName: "" }).success).toBe(
      false,
    );
    expect(platformSettingsSchema.safeParse({}).success).toBe(false);
  });

  it("reports the legal name message", () => {
    const result = platformSettingsSchema.safeParse({ legalName: "" });

    expect(result.error?.issues[0]?.message).toBe("Legal name is required");
  });

  it("accepts a valid contact email", () => {
    const result = platformSettingsSchema.safeParse({
      legalName: "Eggflame",
      contactEmail: "billing@eggflame.com",
    });

    expect(result.success).toBe(true);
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

  it("accepts an omitted contact email", () => {
    const result = platformSettingsSchema.safeParse({
      legalName: "Eggflame",
      contactEmail: undefined,
    });

    expect(result.success).toBe(true);
    expect(result.data?.contactEmail).toBeUndefined();
  });

  it("accepts a fully populated address", () => {
    const address = {
      line1: "1 Rue de la Paix",
      line2: "Floor 3",
      city: "Paris",
      state: "IDF",
      postalCode: "75002",
      country: "FR",
    };
    const result = platformSettingsSchema.safeParse({
      legalName: "Eggflame",
      address,
    });

    expect(result.success).toBe(true);
    expect(result.data?.address).toEqual(address);
  });

  it("accepts a partial address - every address field is optional", () => {
    const result = platformSettingsSchema.safeParse({
      legalName: "Eggflame",
      address: { city: "Paris" },
    });

    expect(result.success).toBe(true);
    expect(result.data?.address).toEqual({ city: "Paris" });
  });

  it("rejects a non-string address field", () => {
    const result = platformSettingsSchema.safeParse({
      legalName: "Eggflame",
      address: { postalCode: 75002 },
    });

    expect(result.success).toBe(false);
  });

  it("accepts optional tax identity fields", () => {
    const result = platformSettingsSchema.safeParse({
      legalName: "Eggflame",
      taxId: "FR12345678901",
      taxIdType: "eu_vat",
    });

    expect(result.success).toBe(true);
  });

  it("does not validate the tax id format", () => {
    expect(
      platformSettingsSchema.safeParse({ legalName: "Eggflame", taxId: "???" })
        .success,
    ).toBe(true);
  });
});
