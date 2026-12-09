import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

const SCRIPTS = path.resolve(import.meta.dirname, "../.github/scripts");

type Commit = {
  tree: string;
  parents: string[];
  files: string[];
  renamedFrom?: string[];
};

const stubs = (() => {
  const dir = mkdtempSync(path.join(tmpdir(), "find-tested-image-"));
  for (const script of ["find-tested-image.sh", "changed-paths.sh"]) {
    copyFileSync(path.join(SCRIPTS, script), path.join(dir, script));
  }
  writeFileSync(
    path.join(dir, "find-pr-image.sh"),
    `#!/usr/bin/env bash
[[ $3 == merge_group ]] && jq -r --arg tree "$1" '.images[$tree] // ""' "$ANSWERS"
`,
  );
  writeFileSync(
    path.join(dir, "gh"),
    `#!/usr/bin/env bash
url=$2 jq=$4
[[ $url == */pulls ]] && { echo '[]' | jq -r "$jq"; exit; }
sha=\${url##*/}
answer=$(jq -c --arg sha "$sha" '.commits[$sha] // empty | {commit: {tree: {sha: .tree}}, parents: [.parents[] | {sha: .}], files: ([.files[] | {filename: .}] + [(.renamedFrom // [])[] | {filename: "docs/renamed.md", previous_filename: .}])}' "$ANSWERS")
[[ -n $answer ]] || exit 1
jq -r "$jq" <<< "$answer"
`,
  );
  for (const file of ["find-tested-image.sh", "find-pr-image.sh", "gh"]) {
    chmodSync(path.join(dir, file), 0o755);
  }
  return dir;
})();

let calls = 0;

const find = (
  commits: Record<string, Commit>,
  images: Record<string, string>,
  drill = "",
) => {
  const answers = path.join(stubs, `answers-${calls++}.json`);
  writeFileSync(answers, JSON.stringify({ commits, images }));
  const result = spawnSync(
    "bash",
    [
      path.join(stubs, "find-tested-image.sh"),
      "head",
      commits.head.tree,
      drill,
    ],
    {
      env: {
        ...process.env,
        PATH: `${stubs}:${process.env.PATH}`,
        GITHUB_REPOSITORY: "Eggflame/app",
        ANSWERS: answers,
      },
      encoding: "utf8",
    },
  );
  return result.stdout.trim().split("\n");
};

const docsOnTopOfApp = {
  head: { tree: "t2", parents: ["app"], files: ["docs/x.md", "AGENTS.md"] },
  app: { tree: "t1", parents: ["older"], files: ["src/app/page.tsx"] },
};

it("finds the image tested for this tree", () => {
  expect(find(docsOnTopOfApp, { t2: "22" })).toEqual([
    "run_id=22",
    "artifact=app-image-t2",
  ]);
});

it("lets a drill use an older image when only docs changed since", () => {
  expect(find(docsOnTopOfApp, { t1: "11" }, "e2e-failure")).toEqual([
    "run_id=11",
    "artifact=app-image-t1",
  ]);
});

it("never uses an older image outside a drill", () => {
  expect(find(docsOnTopOfApp, { t1: "11" })).toEqual([
    "run_id=",
    "artifact=app-image-t2",
  ]);
});

it.each(["src/lib/money.ts", "Dockerfile", ".github/workflows/devserver.yaml"])(
  "stops at a commit that changes the image or the deploy: %s",
  (file) => {
    const commits = {
      head: { tree: "t2", parents: ["app"], files: [file] },
      app: { tree: "t1", parents: [], files: [] },
    };
    expect(find(commits, { t1: "11" }, "unhealthy")).toEqual([
      "run_id=",
      "artifact=app-image-t2",
    ]);
  },
);

it("stops at a commit that moves app code out of the app", () => {
  expect(
    find(
      {
        ...docsOnTopOfApp,
        head: { ...docsOnTopOfApp.head, renamedFrom: ["src/lib/money.ts"] },
      },
      { t1: "11" },
      "unhealthy",
    ),
  ).toEqual(["run_id=", "artifact=app-image-t2"]);
});

it("lets the workflow go on only when the script found a run", () => {
  const check = readFileSync(
    path.resolve(import.meta.dirname, "../.github/workflows/devserver.yaml"),
    "utf8",
  ).match(/^\s*(.*\$image.*) && exit 0$/m)?.[1];
  expect(check).toBeDefined();
  const found = (image: string) =>
    spawnSync("bash", ["-c", `${check}`, "_"], {
      env: { ...process.env, image },
    }).status;
  expect(found("run_id=\nartifact=app-image-t2")).toBe(1);
  expect(found("run_id=11\nartifact=app-image-t1")).toBe(0);
});

it("stops at a merge commit or a commit it cannot read", () => {
  expect(
    find(
      {
        ...docsOnTopOfApp,
        head: { ...docsOnTopOfApp.head, parents: ["app", "x"] },
      },
      { t1: "11" },
      "unhealthy",
    ),
  ).toEqual(["run_id=", "artifact=app-image-t2"]);
  expect(
    find(
      { head: { tree: "t2", parents: ["gone"], files: ["docs/x.md"] } },
      { t1: "11" },
      "unhealthy",
    ),
  ).toEqual(["run_id=", "artifact=app-image-t2"]);
});
