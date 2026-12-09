import { describe, expect, it } from "vitest";
import { assertScrubbed, diffResults, normalize } from "./compare";

describe("normalize", () => {
  it("numbers Stripe ids by first appearance, also inside messages", () => {
    expect(
      normalize({
        first: { id: "tr_1Qa", destination: "acct_9Zz" },
        second: {
          id: "tr_2Qb",
          again: "tr_1Qa",
          message: "[req_abc123] No such destination: 'acct_9Zz'",
        },
      }),
    ).toEqual({
      first: { id: "<tr#1>", destination: "<acct#1>" },
      second: {
        id: "<tr#2>",
        again: "<tr#1>",
        message: "No such destination: '<acct#1>'",
      },
    });
  });

  it("leaves ids that are not Stripe's alone", () => {
    expect(normalize({ step: { payout_id: "payout-differential" } })).toEqual({
      step: { payout_id: "payout-differential" },
    });
  });
});

describe("diffResults", () => {
  it("names the scenario, the step and the field that differ", () => {
    expect(
      diffResults(
        { refusal: { replay: { ok: false, error: { code: null } } } },
        {
          refusal: {
            replay: { ok: false, error: { code: "resource_missing" } },
          },
        },
        { expected: "Stripe", actual: "the fake" },
      ),
    ).toEqual([
      'refusal › replay.error.code: Stripe null, the fake "resource_missing"',
    ]);
  });

  it("reports a field or a scenario that only one side has", () => {
    expect(
      diffResults(
        { a: { step: { ok: true, extra: 1 } }, b: { step: {} } },
        { a: { step: { ok: true } } },
      ),
    ).toEqual([
      "a › step.extra: expected 1, got nothing",
      "b: no result from got",
    ]);
  });

  it("is empty when the results agree", () => {
    const same = { a: { step: { ok: true, lines: ["x", "y"] } } };
    expect(diffResults(same, structuredClone(same))).toEqual([]);
  });
});

describe("assertScrubbed", () => {
  it("passes normalized results", () => {
    expect(() =>
      assertScrubbed(
        normalize({
          step: { id: "tr_1Qa2Bc3De4", payout_id: "payout-differential" },
        }),
      ),
    ).not.toThrow();
  });

  it.each([
    ["an id with an unknown prefix", "xyz_1Qa2Bc3De4Fg"],
    ["a secret key", "sk_test_abc"],
    ["a webhook secret", "whsec_abc"],
    ["an email address", "someone@example.com"],
  ])("refuses %s", (_, value) => {
    expect(() => assertScrubbed({ step: { value } })).toThrow(/Not writing/);
  });
});
