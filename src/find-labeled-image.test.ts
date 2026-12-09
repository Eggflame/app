import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

const SCRIPT = path.resolve(
  import.meta.dirname,
  "../.github/scripts/find-labeled-image.sh",
);
const REPO = "Eggflame/app";
const HEAD = "abc123";

type Run = { id: number; repo?: string; created: string };

const findWith = ({
  runs,
  conclusion = "success",
  artifacts = [{ name: "app-image-tree1", expired: false }],
}: {
  runs: Run[];
  conclusion?: string;
  artifacts?: { name: string; expired: boolean }[];
}) => {
  const bin = mkdtempSync(path.join(tmpdir(), "gh-stub-"));
  const json = (name: string, value: unknown) => {
    const file = path.join(bin, name);
    writeFileSync(file, JSON.stringify(value));
    return file;
  };
  const runsFile = json("runs.json", {
    workflow_runs: runs.map(({ id, repo = REPO, created }) => ({
      id,
      created_at: created,
      head_repository: { full_name: repo },
    })),
  });
  const runFile = json("run.json", { conclusion });
  const artifactsFile = json("artifacts.json", { artifacts });
  writeFileSync(
    path.join(bin, "gh"),
    `#!/usr/bin/env bash
[[ $1 == run ]] && exit 0
case $2 in
*"/workflows/devserver.yaml/runs?"*"head_sha=${HEAD}"*) file=${runsFile} ;;
*/artifacts\\?*) file=${artifactsFile} ;;
*/actions/runs/*) file=${runFile} ;;
*) exit 1 ;;
esac
jq -r "$4" "$file"
`,
  );
  chmodSync(path.join(bin, "gh"), 0o755);
  const result = spawnSync("bash", [SCRIPT, HEAD], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GITHUB_REPOSITORY: REPO,
    },
    encoding: "utf8",
  });
  return { status: result.status, out: result.stdout.trim() };
};

it("finds the image of the newest CI run for the PR head, whatever its tree", () => {
  expect(
    findWith({
      runs: [
        { id: 7, created: "2026-01-01T00:00:00Z" },
        { id: 9, created: "2026-01-02T00:00:00Z" },
      ],
    }),
  ).toEqual({
    status: 0,
    out: "APP_IMAGE_RUN_ID=9\nAPP_IMAGE_ARTIFACT=app-image-tree1",
  });
});

it("never takes a run from a fork", () => {
  expect(
    findWith({
      runs: [{ id: 7, repo: "fork/app", created: "2026-01-01T00:00:00Z" }],
    }).status,
  ).toBe(1);
});

it("fails when the CI run did not pass", () => {
  expect(
    findWith({
      runs: [{ id: 7, created: "2026-01-01T00:00:00Z" }],
      conclusion: "failure",
    }).status,
  ).toBe(1);
});

it("fails when the CI run has no live app image", () => {
  expect(
    findWith({
      runs: [{ id: 7, created: "2026-01-01T00:00:00Z" }],
      artifacts: [
        { name: "app-image-tree1", expired: true },
        { name: "blob-report-1", expired: false },
      ],
    }).status,
  ).toBe(1);
});
