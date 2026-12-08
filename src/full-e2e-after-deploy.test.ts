import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

const SCRIPT = path.resolve(
  import.meta.dirname,
  "../.github/scripts/full-e2e-after-deploy.sh",
);
const REPO = "Eggflame/app";

type Pull = { headRef: string; headRepo?: string; baseRef?: string };

const check = (
  base: string,
  commits: Record<string, Pull | null | "error"> | "error",
  total = commits === "error" ? 0 : Object.keys(commits).length,
) => {
  const bin = mkdtempSync(path.join(tmpdir(), "gh-stub-"));
  const answers = path.join(bin, "answers");
  const compare =
    commits === "error"
      ? null
      : {
          total_commits: total,
          commits: Object.keys(commits).map((sha) => ({ sha })),
        };
  const pulls = Object.fromEntries(
    Object.entries(commits === "error" ? {} : commits).map(([sha, pull]) => [
      sha,
      pull === "error" || pull === null
        ? pull
        : [
            {
              number: 7,
              merged_at: "2026-12-01T00:00:00Z",
              head: {
                ref: pull.headRef,
                repo: { full_name: pull.headRepo ?? REPO },
              },
              base: { ref: pull.baseRef ?? "main" },
            },
          ],
    ]),
  );
  writeFileSync(answers, JSON.stringify({ compare, pulls }));
  writeFileSync(
    path.join(bin, "gh"),
    `#!/usr/bin/env bash
url=$2 jq=$4
if [[ $url == */compare/* ]]; then
	answer=$(jq -c '.compare' ${answers})
else
	sha=\${url%/pulls}; sha=\${sha##*/}
	answer=$(jq -c --arg sha "$sha" '.pulls[$sha]' ${answers})
fi
[[ $answer == null || $answer == '"error"' ]] && exit 1
jq -r "$jq" <<< "$answer"
`,
  );
  chmodSync(path.join(bin, "gh"), 0o755);
  const result = spawnSync("bash", [SCRIPT, base, "head"], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GITHUB_REPOSITORY: REPO,
    },
    encoding: "utf8",
  });
  return result.stdout.trim();
};

it("skips the full suite when every pull request since the last good deploy ran it", () => {
  expect(
    check("base", { a: { headRef: "feat/x" }, b: { headRef: "fix/y" } }),
  ).toBe("hotfix=false");
});

it("runs the full suite when a hotfix merged since the last good deploy", () => {
  expect(
    check("base", {
      a: { headRef: "hotfix/login" },
      b: { headRef: "feat/later" },
    }),
  ).toBe("hotfix=true");
});

it("treats a hotfix/ branch from a fork as a normal pull request", () => {
  expect(
    check("base", { a: { headRef: "hotfix/x", headRepo: "fork/app" } }),
  ).toBe("hotfix=false");
});

it("runs the full suite when it cannot prove every commit ran it", () => {
  expect(check("", { a: { headRef: "feat/x" } })).toBe("hotfix=true");
  expect(check("base", "error")).toBe("hotfix=true");
  expect(check("base", { a: { headRef: "feat/x" } }, 300)).toBe("hotfix=true");
  expect(check("base", { a: { headRef: "feat/x" }, b: "error" })).toBe(
    "hotfix=true",
  );
  expect(check("base", { a: { headRef: "feat/x" }, b: null })).toBe(
    "hotfix=true",
  );
});
