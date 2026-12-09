import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { type Mutant, summarize, survivors } from "./mutation-report";
import { merge, shards } from "./mutation-shards";

const root = resolve(import.meta.dirname, "..");
const dirs: string[] = [];

const run = (env: Record<string, string>, ...args: string[]) => {
  const cwd = mkdtempSync(join(tmpdir(), "mutation-"));
  dirs.push(cwd);
  return spawnSync(
    join(root, "node_modules/.bin/tsx"),
    [join(root, "scripts/mutation.ts"), ...args],
    {
      cwd,
      encoding: "utf8",
      env: { ...process.env, GITHUB_ACTIONS: "", ...env },
    },
  );
};

afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

describe("pnpm test:mutation", () => {
  it("refuses to run outside CI and names the workflow", () => {
    const result = run({});
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("only in CI");
    expect(result.stderr).toContain("gh workflow run mutation.yaml --ref main");
    expect(result.stderr).toContain("-f path=");
  });

  it("refuses with a path too, before it starts Stryker", () => {
    const result = run({}, "src/lib/money.ts");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("only in CI");
  });

  it("runs in CI", () => {
    expect(run({ GITHUB_ACTIONS: "true" }, "src/missing.ts").stderr).toContain(
      "No such path: src/missing.ts",
    );
  });
});

const mutant = (status: string, line: number): Mutant => ({
  status,
  mutatorName: "ArithmeticOperator",
  replacement: "a - b",
  location: {
    start: { line, column: 1 },
    end: { line, column: 6 },
  },
});

const report = {
  files: {
    "src/lib/money.ts": {
      source: "a + b\na + b\na + b",
      mutants: [mutant("Killed", 1), mutant("RuntimeError", 2)],
    },
    "src/features/payouts/db.ts": {
      source: "a + b\na + b\na + b",
      mutants: [
        mutant("NoCoverage", 3),
        mutant("Survived", 2),
        mutant("Timeout", 1),
      ],
    },
  },
};

describe("mutation report", () => {
  it("scores each module over the mutants that could be detected", () => {
    expect(summarize(report).modules).toEqual({
      "src/features/payouts": {
        score: 33.33,
        detected: 1,
        survived: 1,
        noCoverage: 1,
      },
      "src/lib": { score: 100, detected: 1, survived: 0, noCoverage: 0 },
    });
  });

  it("lists the undetected mutants in source order", () => {
    expect(survivors(report)).toEqual([
      "Survived src/features/payouts/db.ts:2:1 ArithmeticOperator: a + b => a - b",
      "NoCoverage src/features/payouts/db.ts:3:1 ArithmeticOperator: a + b => a - b",
    ]);
  });
});

describe("mutation shards", () => {
  const entry = { source: "", mutants: [mutant("Killed", 1)] };

  it("merges the files of each shard into one report", () => {
    const merged = merge([
      { files: { "src/lib/money.ts": entry } },
      { files: { "src/features/payouts/db.ts": entry } },
    ]);
    expect(Object.keys(merged.files).sort()).toEqual([
      "src/features/payouts/db.ts",
      "src/lib/money.ts",
    ]);
  });

  it("gives the same summary as one report", () => {
    const whole = {
      files: {
        "src/lib/money.ts": report.files["src/lib/money.ts"],
        "src/features/payouts/db.ts":
          report.files["src/features/payouts/db.ts"],
      },
    };
    const parts = Object.entries(whole.files).map(([file, value]) => ({
      files: { [file]: value },
    }));
    expect(summarize(merge(parts))).toEqual(summarize(whole));
  });

  it("refuses a file that two shards both ran", () => {
    expect(() =>
      merge([
        { files: { "src/lib/money.ts": entry } },
        { files: { "src/lib/money.ts": entry } },
      ]),
    ).toThrow("more than one report");
  });

  it("splits files into one shard per module", () => {
    const plan = shards(
      ["src/lib/money.ts", "src/features/payouts/db.ts", "src/lib/fx.ts"],
      (module) =>
        module === "src/lib"
          ? ["src/lib/money.ts", "src/lib/fx.ts"]
          : ["src/features/payouts/db.ts", "src/features/payouts/stripe.ts"],
    );
    expect(plan.map(({ slug, files }) => [slug, files])).toEqual([
      ["src-lib", ["src/lib/money.ts", "src/lib/fx.ts"]],
      ["src-features-payouts", ["src/features/payouts/db.ts"]],
    ]);
    expect(plan.map(({ complete }) => complete)).toEqual([true, false]);
  });

  it("marks a module partial when a file is missing", () => {
    const [shard] = shards(["src/lib/money.ts"], () => [
      "src/lib/money.ts",
      "src/lib/fx.ts",
    ]);
    expect(shard.complete).toBe(false);
  });
});
