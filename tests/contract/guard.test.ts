import { describe, expect, it } from "vitest";
import { readContractKey } from "./guard";

describe("readContractKey", () => {
  it("returns a test key", () => {
    expect(readContractKey({ STRIPE_CONTRACT_SECRET_KEY: "sk_test_abc" })).toBe(
      "sk_test_abc",
    );
  });

  it("refuses a missing key", () => {
    expect(() => readContractKey({})).toThrow(
      /STRIPE_CONTRACT_SECRET_KEY is not set/,
    );
  });

  it("refuses a blank key", () => {
    expect(() => readContractKey({ STRIPE_CONTRACT_SECRET_KEY: "  " })).toThrow(
      /is not set/,
    );
  });

  it("refuses a live key", () => {
    expect(() =>
      readContractKey({ STRIPE_CONTRACT_SECRET_KEY: "sk_live_abc" }),
    ).toThrow(/must start with sk_test_/);
  });

  it("refuses a restricted key", () => {
    expect(() =>
      readContractKey({ STRIPE_CONTRACT_SECRET_KEY: "rk_test_abc" }),
    ).toThrow(/must start with sk_test_/);
  });

  it.each(["STRIPE_SECRET_KEY", "STRIPE_API_KEY"])(
    "refuses the key the app uses in %s",
    (name) => {
      expect(() =>
        readContractKey({
          STRIPE_CONTRACT_SECRET_KEY: "sk_test_abc",
          [name]: "sk_test_abc",
        }),
      ).toThrow(new RegExp(`equals ${name}`));
    },
  );
});
