import { describe, expect, it } from "vitest";
import durations from "./e2e-durations.json";
import { criticalTests, parseShard, planShards, testsOf } from "./shards";

describe("testsOf", () => {
  it("names each test the way a Playwright test list does", () => {
    const report = {
      suites: [
        {
          title: "tests/e2e/a.spec.ts",
          specs: [
            {
              title: "top",
              tests: [{ projectName: "browser", results: [{ duration: 5 }] }],
            },
          ],
          suites: [
            {
              title: "group",
              specs: [
                {
                  title: "inner",
                  tests: [
                    {
                      projectName: "browser",
                      results: [{ duration: 2 }, { duration: 3 }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(testsOf(report)).toEqual([
      { key: "[browser] › tests/e2e/a.spec.ts › top", duration: 5 },
      { key: "[browser] › tests/e2e/a.spec.ts › group › inner", duration: 5 },
    ]);
  });
});

describe("planShards", () => {
  const keys = Array.from({ length: 40 }, (_, index) => `test ${index}`);
  const durations = Object.fromEntries(
    keys.map((key, index) => [key, ((index * 37) % 23) + 1]),
  );

  it("puts every test in exactly one shard", () => {
    const shards = planShards([...keys, "new test"], durations, 4);
    expect(shards.flat().sort()).toEqual([...keys, "new test"].sort());
  });

  it("keeps shard durations within 15 percent of each other", () => {
    const weights = planShards(keys, durations, 4).map((shard) =>
      shard.reduce((sum, key) => sum + durations[key], 0),
    );
    expect(Math.min(...weights) / Math.max(...weights)).toBeGreaterThan(0.85);
  });

  it("gives the same plan on every shard's runner", () => {
    expect(planShards([...keys].reverse(), durations, 4)).toEqual(
      planShards(keys, durations, 4),
    );
  });
});

describe("parseShard", () => {
  it("reads a shard like 2/4", () => {
    expect(parseShard("2/4")).toEqual({ current: 2, total: 4 });
  });

  it.each(["0/4", "5/4", "2", "a/b"])("refuses %s", (value) => {
    expect(() => parseShard(value)).toThrow();
  });
});

describe("criticalTests", () => {
  const keys = [
    "[browser] › tests/e2e/payouts.spec.ts › pays",
    "[browser] › tests/e2e/campaigns.spec.ts › plans",
    "[api] › tests/api/session.spec.ts › signs in",
  ];

  it("keeps only the tests of the listed specs", () => {
    expect(
      criticalTests(keys, ["tests/e2e/payouts.spec.ts", "tests/api/"]),
    ).toEqual([keys[0], keys[2]]);
  });

  it("refuses a listed spec that matches no test", () => {
    expect(() =>
      criticalTests(keys, ["tests/e2e/payouts.spec.ts", "tests/e2e/gone.ts"]),
    ).toThrow("tests/e2e/gone.ts");
  });

  it("lists only specs that the suite has", () => {
    expect(criticalTests(Object.keys(durations)).length).toBeGreaterThan(0);
  });
});
