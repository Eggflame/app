import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  forcesFullRun,
  listsSourceFiles,
  readsRepo,
  unitScope,
} from "./unit-scope";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
const exists = () => true;

describe("forcesFullRun", () => {
  it.each([
    ["the Vitest config", "vitest.config.ts"],
    ["the Next config", "next.config.ts"],
    ["the TypeScript config", "tsconfig.json"],
    ["dependencies", "package.json"],
    ["the lockfile", "pnpm-lock.yaml"],
    ["the unit test setup", "src/test/setup.ts"],
    ["a test helper", "src/test/helpers.ts"],
    ["a shared mock", "src/lib/__mocks__/prisma.ts"],
    ["the schema", "prisma/schema.prisma"],
    ["a workflow", ".github/workflows/devserver.yaml"],
    ["a CI script", ".github/scripts/changed-paths.sh"],
    ["a stylesheet", "src/app/globals.css"],
    ["a doc", "docs/engineering/testing.md"],
    ["a JSON fixture", "tests/setup/e2e-durations.json"],
    ["a lint rule", "lint/no-raw-cents.grit"],
  ])("runs everything for %s", (_name, file) => {
    expect(forcesFullRun(file, true)).toBe(true);
  });

  it("runs everything for a deleted module", () => {
    expect(forcesFullRun("src/lib/money.ts", false)).toBe(true);
  });

  it.each([
    "src/features/campaigns/components/admin/creators-cell.tsx",
    "src/lib/money.ts",
    "src/components/ui/button.tsx",
    "src/features/payouts/stripe.ts",
    "scripts/heavy-tests.ts",
    "tests/fakes/stripe/invoices.ts",
    "src/lib/money.test.ts",
  ])("lets the module graph pick the tests for %s", (file) => {
    expect(forcesFullRun(file, true)).toBe(false);
  });
});

describe("readsRepo", () => {
  it.each([
    "src/features/action-inputs.test.ts",
    "src/features/action-clients.test.ts",
    "src/suppressions.test.ts",
    "src/docs.test.ts",
    "src/components/icons.test.ts",
    "scripts/mutation.test.ts",
    "src/rolled-back-release.test.ts",
  ])(
    "always runs %s, which reads or runs source files it does not import",
    (file) => {
      expect(readsRepo(read(file))).toBe(true);
    },
  );

  it("leaves a test that only imports its module to the module graph", () => {
    expect(readsRepo(read("src/lib/money.property.test.ts"))).toBe(false);
  });
});

describe("listsSourceFiles", () => {
  it.each(["src/lib/component-canon.ts", "src/test/source-files.ts"])(
    "runs the tests that import %s",
    (file) => {
      expect(listsSourceFiles(file, read(file))).toBe(true);
    },
  );

  it("ignores a script that lists its own output", () => {
    const file = "scripts/agent-checks.ts";
    expect(listsSourceFiles(file, read(file))).toBe(false);
  });
});

describe("unitScope", () => {
  it("runs everything when nothing changed", () => {
    expect(unitScope([], exists, ["a.test.ts"])).toEqual({ full: true });
  });

  it("runs everything when one file forces it", () => {
    expect(
      unitScope(["src/lib/money.ts", "package.json"], exists, ["a.test.ts"]),
    ).toEqual({ full: true });
  });

  it("passes the changed files and the repo readers to vitest related", () => {
    expect(
      unitScope(["src/lib/money.ts", "src/features/a/x.tsx"], exists, [
        "src/docs.test.ts",
        "src/lib/money.ts",
      ]),
    ).toEqual({
      full: false,
      files: ["src/docs.test.ts", "src/features/a/x.tsx", "src/lib/money.ts"],
    });
  });
});

describe("the quality job", () => {
  const workflow = read(".github/workflows/devserver.yaml");
  const quality = workflow.slice(
    workflow.indexOf("\n    quality:\n"),
    workflow.indexOf("\n    app-image:\n"),
  );

  it("narrows the unit tests only on a pull request", () => {
    expect(quality).toMatch(
      /if \[\[ \$EVENT == pull_request \]\]; then\n\s+git diff --no-renames --name-only HEAD\^1 HEAD \| pnpm exec tsx tests\/setup\/unit-scope\.ts > units\.txt\n\s+fi/,
    );
  });

  it("lets the scope pick tests from both projects, and runs every app unit test when it is empty", () => {
    expect(quality).toMatch(
      /if \[\[ -s units\.txt \]\]; then\n\s+mapfile -t units < units\.txt\n\s+pnpm exec vitest related --run "\$\{units\[@\]\}"\n\s+else\n\s+pnpm exec vitest run --project app\n/,
    );
  });

  it("runs every tooling test in the merge queue and when the change reaches tooling", () => {
    expect(quality).toMatch(
      /if: \$\{\{ !cancelled\(\) && \(github\.event_name == 'merge_group' \|\| needs\.changes\.outputs\.tooling == 'true'\) \}\}\n\s+run: pnpm test:tooling\n/,
    );
  });
});
