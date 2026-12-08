import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const SCRIPT = path.join(ROOT, ".github/scripts/drill.sh");

const check = (point: string, drill: string, ref = "refs/heads/main") =>
  spawnSync("bash", [SCRIPT, point], {
    env: { ...process.env, DRILL: drill, GITHUB_REF: ref },
    encoding: "utf8",
  }).status;

it("never fails a check outside a drill", () => {
  expect(check("unhealthy", "")).toBe(0);
  expect(check("e2e-failure", "", "refs/pull/1/merge")).toBe(0);
});

it("fails only the check that the drill names", () => {
  expect(check("unhealthy", "unhealthy")).toBe(1);
  expect(check("e2e-failure", "unhealthy")).toBe(0);
  expect(check("e2e-failure", "e2e-failure")).toBe(1);
  expect(check("unhealthy", "e2e-failure")).toBe(0);
});

it("refuses an unknown drill or a drill off main", () => {
  expect(check("unhealthy", "other")).toBe(1);
  expect(check("e2e-failure", "unhealthy", "refs/heads/feat/x")).toBe(1);
});

it("keeps drills and the rollback out of the production deploy", () => {
  const workflow = (file: string) =>
    readFileSync(path.join(ROOT, ".github/workflows", file), "utf8");
  expect(workflow("production.yaml")).not.toMatch(/drill|rollback_point/i);
  expect(workflow("deploy-cloud-run.yaml")).not.toMatch(/drill/i);
  expect(workflow("deploy-cloud-run.yaml")).toMatch(
    /rollback_point:[\s\S]*?default: false/,
  );
});
