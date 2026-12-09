import { describe, expect, it } from "vitest";
import { CORE_SPECS } from "./affected";
import durations from "./e2e-durations.json";
import {
  criticalTests,
  onlySpecs,
  parseShard,
  planShards,
  shardCount,
  testsOf,
} from "./shards";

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

describe("shardCount", () => {
  const all = Object.keys(durations);
  const weight = (keys: string[]) =>
    keys.reduce(
      (sum, key) => sum + durations[key as keyof typeof durations],
      0,
    );
  const heaviest = (keys: string[], total: number) =>
    Math.max(...planShards(keys, durations, total).map(weight));
  const specs = [...new Set(all.map((key) => key.split(" › ")[1]))];

  it("keeps all 7 shards for the full suite", () => {
    expect(shardCount(all, all, durations, 7)).toBe(7);
  });

  it("needs one shard for the money and auth core that every narrowed run plans", () => {
    const core = onlySpecs(all, CORE_SPECS);
    expect(weight(core)).toBeLessThan(weight(all) / 7);
    expect(shardCount(core, all, durations, 7)).toBe(1);
  });

  it("never plans 0 shards or more shards than tests", () => {
    expect(shardCount([], all, durations, 7)).toBe(1);
    expect(shardCount(all.slice(0, 2), all, durations, 40)).toBeLessThanOrEqual(
      2,
    );
  });

  it.each([
    ...specs.map((spec) => [spec]),
    ...specs.map((_spec, index) => specs.slice(0, index + 1)),
  ])(
    "plans no shard heavier than a full run's heaviest, and none empty: %s",
    (...chosen) => {
      const planned = onlySpecs(all, chosen);
      const count = shardCount(planned, all, durations, 7);
      const shards = planShards(planned, durations, count);
      expect(shards.every((shard) => shard.length > 0)).toBe(true);
      expect(Math.max(...shards.map(weight))).toBeLessThanOrEqual(
        heaviest(all, 7),
      );
    },
  );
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
