import { describe, expect, it } from "vitest";
import {
  addressSchema,
  adminBillingInfoSchema,
  brandBillingInfoSchema,
  brandProfileSchema,
  createBrandSchema,
  currencySchema,
} from "./schema";

const validBrand = {
  name: "Acme",
  ownerEmail: "owner@acme.com",
  ownerName: "Ada Lovelace",
  billingEmail: "billing@acme.com",
  currency: "EUR",
  billingAddress: {
    line1: "1 Main St",
    city: "Amsterdam",
    postalCode: "1011AB",
    country: "NL",
  },
  paymentTerms: 30,
};

describe("currencySchema", () => {
  it.each(["EUR", "USD", "GBP"])("accepts uppercase code %s", (code) => {
    expect(currencySchema.safeParse(code).success).toBe(true);
  });

  it("rejects a lowercase code: the regex is case-sensitive and does not normalise", () => {
    const result = currencySchema.safeParse("eur");
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "Currency must be a 3-letter ISO 4217 code",
    );
  });

  it.each(["Eur", "EU", "EURO", "", "E1R", "€€€"])("rejects %s", (code) => {
    expect(currencySchema.safeParse(code).success).toBe(false);
  });

  it("rejects a padded code", () => {
    expect(currencySchema.safeParse(" EUR").success).toBe(false);
    expect(currencySchema.safeParse("EUR ").success).toBe(false);
  });
});

describe("addressSchema", () => {
  it("accepts a minimal address without line2/state", () => {
    const result = addressSchema.safeParse({
      line1: "1 Main St",
      city: "Amsterdam",
      postalCode: "1011AB",
      country: "NL",
    });
    expect(result.success).toBe(true);
  });

  it.each([
    ["line1", "Address line 1 is required"],
    ["city", "City is required"],
    ["postalCode", "Postal code is required"],
    ["country", "Country is required"],
  ])("requires a non-empty %s", (field, message) => {
    const result = addressSchema.safeParse({
      line1: "1 Main St",
      city: "Amsterdam",
      postalCode: "1011AB",
      country: "NL",
      [field]: "",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(message);
  });
});

describe("createBrandSchema paymentTerms", () => {
  it("accepts the boundaries 1 and 365", () => {
    expect(
      createBrandSchema.safeParse({ ...validBrand, paymentTerms: 1 }).success,
    ).toBe(true);
    expect(
      createBrandSchema.safeParse({ ...validBrand, paymentTerms: 365 }).success,
    ).toBe(true);
  });

  it("rejects 0 days", () => {
    const result = createBrandSchema.safeParse({
      ...validBrand,
      paymentTerms: 0,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Must be at least 1 day");
  });

  it("rejects 366 days", () => {
    const result = createBrandSchema.safeParse({
      ...validBrand,
      paymentTerms: 366,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Must be at most 365 days");
  });

  it("rejects a fractional number of days", () => {
    expect(
      createBrandSchema.safeParse({ ...validBrand, paymentTerms: 30.5 })
        .success,
    ).toBe(false);
  });

  it("does not coerce a numeric string", () => {
    expect(
      createBrandSchema.safeParse({ ...validBrand, paymentTerms: "30" })
        .success,
    ).toBe(false);
  });

  it("requires paymentTerms outright", () => {
    const { paymentTerms: _omitted, ...rest } = validBrand;
    expect(createBrandSchema.safeParse(rest).success).toBe(false);
  });
});

describe("createBrandSchema other fields", () => {
  it("rejects a one-character name", () => {
    const result = createBrandSchema.safeParse({ ...validBrand, name: "A" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "Name must be at least 2 characters",
    );
  });

  it("rejects an invalid billing email", () => {
    const result = createBrandSchema.safeParse({
      ...validBrand,
      billingEmail: "nope",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "Invalid billing email address",
    );
  });

  it("leaves taxId and taxIdType optional", () => {
    const result = createBrandSchema.safeParse(validBrand);
    expect(result.data?.taxId).toBeUndefined();
    expect(result.data?.taxIdType).toBeUndefined();
  });

  it("leaves internalNotes optional", () => {
    const result = createBrandSchema.safeParse(validBrand);
    expect(result.success).toBe(true);
    expect(result.data?.internalNotes).toBeUndefined();
  });

  it("accepts internalNotes when provided", () => {
    const result = createBrandSchema.safeParse({
      ...validBrand,
      internalNotes: "Prefers quarterly invoices",
    });
    expect(result.success).toBe(true);
    expect(result.data?.internalNotes).toBe("Prefers quarterly invoices");
  });

  it("rejects internalNotes over 50,000 characters", () => {
    const result = createBrandSchema.safeParse({
      ...validBrand,
      internalNotes: "a".repeat(50_001),
    });
    expect(result.success).toBe(false);
  });
});

describe("brandProfileSchema", () => {
  const base = { organizationId: "org_1", name: "Acme", slug: "acme" };

  it("accepts an empty-string website via the literal escape hatch", () => {
    expect(brandProfileSchema.safeParse({ ...base, website: "" }).success).toBe(
      true,
    );
  });

  it("rejects a non-URL, non-empty website", () => {
    expect(
      brandProfileSchema.safeParse({ ...base, website: "acme" }).success,
    ).toBe(false);
  });
});

describe("brandBillingInfoSchema", () => {
  const validBilling = {
    billingEmail: "billing@vectorbase.dev",
    billingAddress: {
      line1: "Torstrasse 140",
      city: "Berlin",
      postalCode: "10119",
      country: "DE",
    },
    taxId: "DE314159265",
    taxIdType: "eu_vat",
  };

  it("accepts valid EU billing info with a tax ID", () => {
    expect(brandBillingInfoSchema.safeParse(validBilling).success).toBe(true);
  });

  it("requires taxId for EU countries", () => {
    const result = brandBillingInfoSchema.safeParse({
      ...validBilling,
      taxId: "   ",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["taxId"]);
  });

  it("allows blank taxId outside the EU", () => {
    expect(
      brandBillingInfoSchema.safeParse({
        ...validBilling,
        billingAddress: { ...validBilling.billingAddress, country: "US" },
        taxId: "",
      }).success,
    ).toBe(true);
  });
});

it("a Tax ID for a country with no Stripe tax ID type is refused by the create and billing forms", () => {
  const input = {
    ...validBrand,
    organizationId: "org_1",
    billingAddress: { ...validBrand.billingAddress, country: "AF" },
    taxId: "123456",
    taxIdType: "",
  };
  for (const schema of [
    createBrandSchema,
    brandBillingInfoSchema,
    adminBillingInfoSchema,
  ]) {
    expect(schema.safeParse(input).error?.issues).toEqual([
      expect.objectContaining({ path: ["taxId"] }),
    ]);
    expect(schema.safeParse({ ...input, taxId: "" }).success).toBe(true);
  }
});
