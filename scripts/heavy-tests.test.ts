import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isAgentShell, refusal } from "./heavy-tests";

const script = join(import.meta.dirname, "heavy-tests.ts");

const cleanEnv = (extra: Record<string, string> = {}) => {
  const clean = { ...process.env };
  for (const key of ["AI_AGENT", "CLAUDECODE", "CI", "GITHUB_ACTIONS"]) {
    delete clean[key];
  }
  return { ...clean, ...extra };
};

const guarded = (suite: string, env: Record<string, string>) => {
  return spawnSync(
    "pnpm",
    ["exec", "tsx", script, suite, "tests/integration/x.integration.test.ts"],
    {
      encoding: "utf8",
      env: cleanEnv(env),
    },
  );
};

describe("isAgentShell", () => {
  it("is true for AI_AGENT or CLAUDECODE", () => {
    expect(isAgentShell({ AI_AGENT: "x" })).toBe(true);
    expect(isAgentShell({ CLAUDECODE: "1" })).toBe(true);
  });

  it("is false for a person's terminal", () => {
    expect(isAgentShell({})).toBe(false);
  });

  it("is false in CI, even when an agent variable is set", () => {
    expect(
      isAgentShell({ CI: "true", GITHUB_ACTIONS: "true", AI_AGENT: "x" }),
    ).toBe(false);
  });
});

describe("refusal", () => {
  it("maps integration files to the matching test:ci command", () => {
    const text = refusal("integration", [
      "--reporter=json",
      "tests/integration/a.integration.test.ts",
      "tests/integration/b.integration.test.ts",
    ]);
    expect(text).toContain(
      "pnpm test:ci integration tests/integration/a.integration.test.ts tests/integration/b.integration.test.ts\n",
    );
    expect(text).not.toContain("--reporter");
  });

  it("maps e2e specs, dropping line numbers and flags", () => {
    const text = refusal("e2e", [
      "tests/e2e/x.spec.ts:12",
      "--headed",
      "tests/api/y.spec.ts",
    ]);
    expect(text).toContain(
      "pnpm test:ci e2e tests/e2e/x.spec.ts tests/api/y.spec.ts\n",
    );
  });

  it("names the whole suite when no file is given", () => {
    expect(refusal("e2e:ui", [])).toContain("pnpm test:ci e2e\n");
  });
});

describe("pnpm test:integration and test:e2e in an agent shell", {
  timeout: 30_000,
}, () => {
  it.each(["integration", "e2e", "e2e:ui"])(
    "%s exits 1 before it starts anything",
    (suite) => {
      const result = guarded(suite, { AI_AGENT: "test" });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("pnpm test:ci");
    },
  );

  it("is not refused when CI is set", () => {
    const result = guarded("nope", { AI_AGENT: "test", CI: "true" });
    expect(result.stderr).toContain('Unknown suite "nope"');
    expect(result.stderr).not.toContain("pnpm test:ci");
  });

  it("runs the suite as before without agent variables", () => {
    const result = spawnSync(
      "pnpm",
      [
        "exec",
        "tsx",
        script,
        "integration",
        "tests/integration/no-such-file.integration.test.ts",
      ],
      { encoding: "utf8", env: cleanEnv() },
    );
    expect(`${result.stdout}${result.stderr}`).toContain("No test files found");
    expect(result.stderr).not.toContain("pnpm test:ci");
  });
});
