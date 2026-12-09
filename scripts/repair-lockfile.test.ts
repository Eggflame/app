import { describe, expect, it } from "vitest";
import {
  type Run,
  repair,
  updatedDependencies,
  youngPackages,
} from "./repair-lockfile";

const violation = `  × installing dependencies
  ╰─▶ 2 lockfile entries failed verification:
        @mongodb-js/saslprep@1.6.5 was published at 2026-12-07T19:49:28.669Z, within the minimumReleaseAge cutoff (2026-12-02T09:24:59.422Z)
        semver@7.8.1 was published at 2026-12-08T10:00:00.000Z, within the minimumReleaseAge cutoff (2026-12-02T09:24:59.422Z)
        @mongodb-js/saslprep@1.6.5 was published at 2026-12-07T19:49:28.669Z, within the minimumReleaseAge cutoff (2026-12-02T09:24:59.422Z)
  help: The lockfile contains entries that the active policies reject.`;

const fake = (results: { status: number; output: string }[]) => {
  const calls: string[] = [];
  const run: Run = (dir, args) => {
    calls.push(`${dir}: pnpm ${args.join(" ")}`);
    const next = results.shift();
    if (!next) throw new Error("unexpected pnpm call");
    return next;
  };
  return { run, calls };
};

describe("youngPackages", () => {
  it("names each package that pnpm rejects for its age, once", () => {
    expect(youngPackages(violation)).toEqual([
      "@mongodb-js/saslprep",
      "semver",
    ]);
  });

  it("finds nothing in other output", () => {
    expect(youngPackages("ERR_PNPM_OUTDATED_LOCKFILE")).toEqual([]);
  });
});

describe("repair", () => {
  it("leaves a lockfile that passes alone", () => {
    const { run, calls } = fake([{ status: 0, output: "" }]);
    expect(repair(run, ".", ["mongodb"])).toEqual([]);
    expect(calls).toEqual([".: pnpm install --lockfile-only --ignore-scripts"]);
  });

  it("re-resolves only the young packages and checks the result", () => {
    const { run, calls } = fake([
      { status: 1, output: violation },
      { status: 0, output: "" },
      { status: 0, output: "" },
    ]);
    expect(repair(run, "services/redirect", ["mongodb"])).toEqual([
      "@mongodb-js/saslprep",
      "semver",
    ]);
    expect(calls).toEqual([
      "services/redirect: pnpm install --lockfile-only --ignore-scripts",
      "services/redirect: pnpm update @mongodb-js/saslprep semver --lockfile-only --ignore-scripts",
      "services/redirect: pnpm install --lockfile-only --ignore-scripts",
    ]);
  });

  it("fails when no older version fits package.json", () => {
    const { run } = fake([
      { status: 1, output: violation },
      { status: 1, output: "" },
      { status: 1, output: violation },
    ]);
    expect(() => repair(run, ".", ["mongodb"])).toThrow("@dependabot recreate");
  });

  it("never undoes the update the PR is for", () => {
    const { run, calls } = fake([{ status: 1, output: violation }]);
    expect(() => repair(run, ".", ["semver"])).toThrow(
      "semver in . is what this PR updates",
    );
    expect(calls).toHaveLength(1);
  });

  it("fails on an install error that is not about age", () => {
    const { run } = fake([{ status: 1, output: "ERR_PNPM_OUTDATED_LOCKFILE" }]);
    expect(() => repair(run, ".", ["mongodb"])).toThrow(
      "other than minimumReleaseAge",
    );
  });
});

describe("updatedDependencies", () => {
  it("reads the names from a Dependabot commit message", () => {
    const message = `Bumps the security group with 2 updates.

---
updated-dependencies:
- dependency-name: mongodb
  dependency-version: 7.8.0
  dependency-type: direct:development
  dependency-group: security
- dependency-name: "@mongodb-js/saslprep"
  dependency-version: 1.6.5
...
`;
    expect(updatedDependencies(message)).toEqual([
      "mongodb",
      "@mongodb-js/saslprep",
    ]);
  });
});
