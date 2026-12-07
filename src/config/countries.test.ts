import { describe, expect, it } from "vitest";

import { getCountry } from "./countries";

describe("countries", () => {
  it("looks up codes case-insensitively", () => {
    expect(getCountry("nl")).toEqual({
      code: "NL",
      name: "Netherlands",
      flag: "🇳🇱",
    });
  });

  it("returns undefined for an unknown code", () => {
    expect(getCountry("ZZ")).toBeUndefined();
  });
});
