import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const SCRIPT = path.join(ROOT, ".github/scripts/refuse-rolled-back.sh");

type Job = [name: string, conclusion: string];
type Run = {
  id: number;
  head_sha: string;
  status: string;
  created_at: string;
  jobs: Job[];
};

const rolledBackJobs: Job[] = [
  ["app-deploy / deploy", "success"],
  ["app-deploy-check", "success"],
  ["e2e-after-deploy (1)", "failure"],
  ["app-rollback", "success"],
];
const deployedJobs: Job[] = [
  ["app-deploy / deploy", "success"],
  ["app-deploy-check", "success"],
  ["app-rollback", "skipped"],
];
const run = (
  id: number,
  head_sha: string,
  jobs: Job[],
  status = "completed",
): Run => ({
  id,
  head_sha,
  status,
  created_at: `2026-01-0${id}T00:00:00Z`,
  jobs,
});

const refuse = (runs: Run[], commit: string, broken = "") => {
  const dir = mkdtempSync(path.join(tmpdir(), "refuse-rolled-back-"));
  const data = path.join(dir, "runs.json");
  writeFileSync(data, JSON.stringify(runs));
  writeFileSync(
    path.join(dir, "gh"),
    `#!/usr/bin/env bash
url=$2
[[ $BROKEN == all ]] && exit 1
[[ $BROKEN == jobs && $url == */jobs\\?* ]] && exit 1
expr=$4
case $url in
*/jobs\\?*) id=$(sed -E 's|.*/runs/([0-9]+)/jobs.*|\\1|' <<< "$url")
  jq -r --argjson id "$id" '.[] | select(.id == $id) | .jobs | map({name: .[0], conclusion: .[1]}) | {jobs: .}' "$DATA" | jq -r "$expr" ;;
*head_sha=*) sha=$(sed -E 's|.*head_sha=([^&]*).*|\\1|' <<< "$url")
  jq --arg sha "$sha" '{workflow_runs: map(select(.head_sha == $sha))}' "$DATA" | jq -r "$expr" ;;
*created=*) since=$(sed -E 's|.*created=>([^&]*).*|\\1|' <<< "$url")
  jq --arg since "$since" '{workflow_runs: map(select(.created_at > $since and (.jobs | map(select(.[1] == "failure")) | length == 0)))}' "$DATA" | jq -r "$expr" ;;
esac
`,
  );
  chmodSync(path.join(dir, "gh"), 0o755);
  const result = spawnSync("bash", [SCRIPT, commit], {
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "o/r",
      DATA: data,
      BROKEN: broken,
    },
    encoding: "utf8",
  });
  return { status: result.status, out: result.stdout + result.stderr };
};

describe("refuse-rolled-back.sh", () => {
  it("refuses a commit whose devserver run rolled back", () => {
    const result = refuse([run(1, "bad", rolledBackJobs)], "bad");
    expect(result.status).toBe(1);
    expect(result.out).toContain("rolled back bad");
  });

  it("allows a commit whose run deployed", () => {
    expect(refuse([run(1, "good", deployedJobs)], "good").status).toBe(0);
  });

  it("allows a commit that has no run", () => {
    expect(refuse([run(1, "other", deployedJobs)], "good").status).toBe(0);
  });

  it("refuses a rolled back commit even when a later run deployed and passed", () => {
    const result = refuse(
      [run(1, "bad", rolledBackJobs), run(2, "fix", deployedJobs)],
      "bad",
    );
    expect(result.status).toBe(1);
    expect(result.out).toContain("rolled back bad");
  });

  it("refuses when a run of the commit is still running", () => {
    const result = refuse([run(1, "new", deployedJobs, "in_progress")], "new");
    expect(result.status).toBe(1);
    expect(result.out).toContain("still running");
  });

  it("refuses when it cannot read the runs", () => {
    expect(refuse([], "any", "all").status).toBe(1);
  });

  it("refuses when the jobs lookup fails", () => {
    expect(refuse([run(1, "bad", deployedJobs)], "bad", "jobs").status).toBe(1);
  });

  it("counts only push runs on main and every attempt of a run", () => {
    const script = readFileSync(SCRIPT, "utf8");
    expect(script).toContain("event=push&branch=main");
    expect(script).toContain("jobs?filter=all");
  });
});

describe("production.yaml", () => {
  const workflow = readFileSync(
    path.join(ROOT, ".github/workflows/production.yaml"),
    "utf8",
  );

  it("runs the check before either deploy", () => {
    expect(workflow).toContain("refuse-rolled-back.sh");
    for (const job of ["app-deploy", "redirect-deploy"]) {
      expect(workflow).toMatch(
        new RegExp(`\\n    ${job}:\\n        needs: release-ready\\n`),
      );
    }
    expect(workflow).toMatch(
      /\n {4}release-ready:\n {8}needs: \[[^\]]*refuse-rolled-back/,
    );
    expect(workflow).toContain("needs.refuse-rolled-back.result == 'success'");
  });

  it("runs the unverified-commit check before either deploy, fail closed", () => {
    expect(workflow).toContain("scripts/refuse-unverified-release.ts");
    for (const job of ["app-deploy", "redirect-deploy"]) {
      expect(workflow).toMatch(
        new RegExp(`\\n    ${job}:\\n        needs: release-ready\\n`),
      );
    }
    expect(workflow).toMatch(
      /\n {4}release-ready:\n {8}needs: \[[^\]]*refuse-unverified/,
    );
    expect(workflow).toContain("needs.refuse-unverified.result == 'success'");
    expect(workflow).not.toContain("continue-on-error");
  });
});
