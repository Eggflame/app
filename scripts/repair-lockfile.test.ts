import { describe, expect, it } from "vitest";
import { type Run, repair, youngPackages } from "./repair-lockfile";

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
    expect(repair(run, ".")).toEqual([]);
    expect(calls).toEqual([".: pnpm install --lockfile-only --ignore-scripts"]);
  });

  it("re-resolves only the young packages and checks the result", () => {
    const { run, calls } = fake([
      { status: 1, output: violation },
      { status: 0, output: "" },
      { status: 0, output: "" },
    ]);
    expect(repair(run, "services/redirect")).toEqual([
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
    expect(() => repair(run, ".")).toThrow("@dependabot recreate");
  });

  it("fails on an install error that is not about age", () => {
    const { run } = fake([{ status: 1, output: "ERR_PNPM_OUTDATED_LOCKFILE" }]);
    expect(() => repair(run, ".")).toThrow("other than minimumReleaseAge");
  });
});
