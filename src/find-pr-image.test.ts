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
const HEAD = "abc123";
const TRUSTED = `pull_request\tsuccess\t.github/workflows/devserver.yaml\t${REPO}\t${HEAD}`;

const findWith = (
  runs: Record<string, string>,
  apiFails = false,
  event = "pull_request",
) => {
  const bin = mkdtempSync(path.join(tmpdir(), "gh-stub-"));
  const cases = Object.entries(runs)
    .map(([id, line]) => `*/actions/runs/${id}) printf '%s\\n' '${line}' ;;`)
    .join("\n");
  writeFileSync(
    path.join(bin, "gh"),
    `#!/usr/bin/env bash
${apiFails ? "exit 1" : ""}
case $2 in
*/actions/artifacts\\?*) printf '%s\\n' ${Object.keys(runs).join(" ")} ;;
${cases}
esac
`,
  );
  chmodSync(path.join(bin, "gh"), 0o755);
  return execFileSync("bash", [SCRIPT, "tree", HEAD, event], {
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
      7: `pull_request\tsuccess\t.github/workflows/devserver.yaml\tfork/app\t${HEAD}`,
    }),
  ).toBe("");
});

it("never picks a failed run", () => {
  expect(
    findWith({
      7: `pull_request\tfailure\t.github/workflows/devserver.yaml\t${REPO}\t${HEAD}`,
    }),
  ).toBe("");
});

it("never picks a run of another workflow or event", () => {
  expect(
    findWith({
      7: `pull_request\tsuccess\t.github/workflows/other.yaml\t${REPO}\t${HEAD}`,
      8: `push\tsuccess\t.github/workflows/devserver.yaml\t${REPO}\t${HEAD}`,
    }),
  ).toBe("");
});

it("skips an untrusted run and takes the next trusted one", () => {
  expect(
    findWith({
      7: `pull_request\tsuccess\t.github/workflows/devserver.yaml\tfork/app\t${HEAD}`,
      8: TRUSTED,
    }),
  ).toBe("8");
});

it("never picks a run that another branch started with this tree's name", () => {
  expect(
    findWith({
      7: `pull_request\tsuccess\t.github/workflows/devserver.yaml\t${REPO}\tother-head`,
    }),
  ).toBe("");
});

it("prints nothing when the GitHub API fails", () => {
  expect(findWith({ 7: TRUSTED }, true)).toBe("");
});

it("picks the merge queue run that built the landed commit, even while it finishes", () => {
  const queue = (conclusion: string) =>
    `merge_group\t${conclusion}\t.github/workflows/devserver.yaml\t${REPO}\t${HEAD}`;
  expect(findWith({ 7: queue("success") }, false, "merge_group")).toBe("7");
  expect(findWith({ 7: queue("") }, false, "merge_group")).toBe("7");
  expect(findWith({ 7: queue("failure") }, false, "merge_group")).toBe("");
  expect(findWith({ 7: TRUSTED }, false, "merge_group")).toBe("");
});

it("never picks an unfinished pull request run", () => {
  expect(
    findWith({
      7: `pull_request\t\t.github/workflows/devserver.yaml\t${REPO}\t${HEAD}`,
    }),
  ).toBe("");
});
