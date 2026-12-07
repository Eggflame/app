import { describe, expect, it } from "vitest";
import { countMissingFields, emptyDefaults } from "./brand-create-page";

describe("countMissingFields", () => {
  it("counts each empty required field once", () => {
    expect(countMissingFields(emptyDefaults())).toBe(7);
  });

  it("counts a bad billing email the admin typed", () => {
    expect(
      countMissingFields({ ...emptyDefaults(), billingEmail: "nope" }),
    ).toBe(8);
  });

  it("is zero when every required field is filled", () => {
    expect(
      countMissingFields({
        ...emptyDefaults(),
        name: "Acme",
        ownerEmail: "ops@acme.test",
        ownerName: "Ada Lovelace",
        billingAddress: {
          line1: "1 Main St",
          city: "Utrecht",
          postalCode: "3511",
          country: "NL",
        },
      }),
    ).toBe(0);
  });
});
