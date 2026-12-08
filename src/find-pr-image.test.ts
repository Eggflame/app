import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

const SCRIPT = path.resolve(
  import.meta.dirname,
  "../.github/scripts/find-pr-image.sh",
);
const REPO = "Eggflame/app";
const TRUSTED = `pull_request\tsuccess\t.github/workflows/devserver.yaml\t${REPO}`;

const findWith = (runs: Record<string, string>) => {
  const bin = mkdtempSync(path.join(tmpdir(), "gh-stub-"));
  const cases = Object.entries(runs)
    .map(([id, line]) => `*/actions/runs/${id}) printf '%s\\n' '${line}' ;;`)
    .join("\n");
  writeFileSync(
    path.join(bin, "gh"),
    `#!/usr/bin/env bash
case $2 in
*/actions/artifacts\\?*) printf '%s\\n' ${Object.keys(runs).join(" ")} ;;
${cases}
esac
`,
  );
  chmodSync(path.join(bin, "gh"), 0o755);
  return execFileSync("bash", [SCRIPT, "tree"], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GITHUB_REPOSITORY: REPO,
    },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
};

it("picks a successful pull request run from this repository", () => {
  expect(findWith({ 7: TRUSTED })).toBe("7");
});

it("never picks a run from a fork", () => {
  expect(
    findWith({
      7: `pull_request\tsuccess\t.github/workflows/devserver.yaml\tfork/app`,
    }),
  ).toBe("");
});

it("never picks a failed run", () => {
  expect(
    findWith({
      7: `pull_request\tfailure\t.github/workflows/devserver.yaml\t${REPO}`,
    }),
  ).toBe("");
});

it("never picks a run of another workflow or event", () => {
  expect(
    findWith({
      7: `pull_request\tsuccess\t.github/workflows/other.yaml\t${REPO}`,
      8: `push\tsuccess\t.github/workflows/devserver.yaml\t${REPO}`,
    }),
  ).toBe("");
});

it("skips an untrusted run and takes the next trusted one", () => {
  expect(
    findWith({
      7: `pull_request\tsuccess\t.github/workflows/devserver.yaml\tfork/app`,
      8: TRUSTED,
    }),
  ).toBe("8");
});
