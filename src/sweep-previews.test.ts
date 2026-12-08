import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

const SCRIPT = path.resolve(
  import.meta.dirname,
  "../.github/scripts/sweep-previews.sh",
);

type Setup = {
  revisions: { name: string; pr?: string }[];
  tags: string[];
  states: Record<string, string>;
  failDelete?: string;
  latest?: string;
};

const sweep = ({
  revisions,
  tags,
  states,
  failDelete = "",
  latest = "base",
}: Setup) => {
  const bin = mkdtempSync(path.join(tmpdir(), "sweep-stub-"));
  const calls = path.join(bin, "calls");
  writeFileSync(calls, "");
  const revisionJson = JSON.stringify(
    revisions.map(({ name, pr }) => ({
      metadata: { name, labels: pr ? { pr } : {} },
    })),
  );
  const serviceJson = JSON.stringify({
    status: { latestCreatedRevisionName: latest },
    spec: {
      traffic: [
        { revisionName: "base", percent: 100 },
        ...tags.map((tag) => ({ tag, revisionName: `rev-${tag}` })),
      ],
    },
  });
  writeFileSync(
    path.join(bin, "gcloud"),
    `#!/usr/bin/env bash
echo "$*" >> ${calls}
case "$2 $3" in
"revisions list") printf '%s' '${revisionJson}' ;;
"services describe") printf '%s' '${serviceJson}' ;;
"revisions delete") [[ $4 != "${failDelete}" ]] ;;
esac
`,
  );
  writeFileSync(
    path.join(bin, "gh"),
    `#!/usr/bin/env bash
pr=\${2##*/}
case $pr in
${Object.entries(states)
  .map(([pr, state]) => `${pr}) echo ${state} ;;`)
  .join("\n")}
*) exit 1 ;;
esac
`,
  );
  chmodSync(path.join(bin, "gcloud"), 0o755);
  chmodSync(path.join(bin, "gh"), 0o755);
  const result = spawnSync("bash", [SCRIPT], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "Eggflame/app",
    },
    encoding: "utf8",
  });
  const changes = readFileSync(calls, "utf8")
    .split("\n")
    .filter((line) => /update-traffic|revisions delete/.test(line))
    .map((line) =>
      line.replace(" --quiet --region europe-west1 --project eggflame", ""),
    );
  return { status: result.status, changes };
};

it("removes the tags and revisions of closed PRs and keeps open ones", () => {
  const { status, changes } = sweep({
    revisions: [
      { name: "preview-pr-1-aaa", pr: "1" },
      { name: "preview-00003-x", pr: "1" },
      { name: "preview-pr-2-bbb", pr: "2" },
      { name: "preview-pr-3-ccc", pr: "3" },
      { name: "preview-00001-y" },
    ],
    tags: ["pr-1", "pr-2"],
    states: { "1": "closed", "2": "open", "3": "closed" },
  });
  expect(status).toBe(0);
  expect(changes).toEqual([
    "run services update-traffic preview --remove-tags pr-1",
    "run revisions delete preview-pr-1-aaa",
    "run revisions delete preview-00003-x",
    "run revisions delete preview-pr-3-ccc",
  ]);
});

it("changes nothing when every PR with a preview is open", () => {
  const { status, changes } = sweep({
    revisions: [{ name: "preview-pr-2-bbb", pr: "2" }],
    tags: ["pr-2"],
    states: { "2": "open" },
  });
  expect(status).toBe(0);
  expect(changes).toEqual([]);
});

it("changes nothing when a PR state cannot be read", () => {
  const { status, changes } = sweep({
    revisions: [
      { name: "preview-pr-1-aaa", pr: "1" },
      { name: "preview-pr-4-ddd", pr: "4" },
    ],
    tags: ["pr-1", "pr-4"],
    states: { "1": "closed" },
  });
  expect(status).not.toBe(0);
  expect(changes).toEqual([]);
});

it("deletes the other revisions and fails when one delete fails", () => {
  const { status, changes } = sweep({
    revisions: [
      { name: "preview-pr-1-aaa", pr: "1" },
      { name: "preview-pr-3-ccc", pr: "3" },
    ],
    tags: [],
    states: { "1": "closed", "3": "closed" },
    failDelete: "preview-pr-1-aaa",
  });
  expect(status).toBe(1);
  expect(changes).toEqual([
    "run revisions delete preview-pr-1-aaa",
    "run revisions delete preview-pr-3-ccc",
  ]);
});

it("keeps the latest created revision, which Cloud Run cannot delete", () => {
  const { status, changes } = sweep({
    revisions: [
      { name: "preview-pr-1-aaa", pr: "1" },
      { name: "preview-pr-1-bbb", pr: "1" },
    ],
    tags: ["pr-1"],
    states: { "1": "closed" },
    latest: "preview-pr-1-bbb",
  });
  expect(status).toBe(0);
  expect(changes).toEqual([
    "run services update-traffic preview --remove-tags pr-1",
    "run revisions delete preview-pr-1-aaa",
  ]);
});
