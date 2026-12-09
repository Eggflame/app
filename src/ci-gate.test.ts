import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const workflow = readFileSync(
  path.resolve(import.meta.dirname, "../.github/workflows/devserver.yaml"),
  "utf8",
);

const jobs = Object.fromEntries(
  workflow
    .slice(workflow.indexOf("\njobs:\n"))
    .split(/^ {4}([\w-]+):$/m)
    .slice(1)
    .flatMap((part, i, parts) => (i % 2 ? [] : [[part, parts[i + 1]]])),
);

const NOT_CHECKS = [
  "gate",
  "e2e-report",
  "app-deploy-check",
  "preview",
  "queue-revision",
];

const runsOnChecks = (body: string) => {
  const condition = /^ {8}if: (.*)$/m.exec(body)?.[1] ?? "";
  if (
    /event_name == 'pull_request'|event_name == 'merge_group'/.test(condition)
  )
    return true;
  if (/event_name == 'push'|event_name == 'schedule'/.test(condition))
    return false;
  return true;
};

it("the gate needs every job that runs on pull requests or in the merge queue", () => {
  const needs = /^ {8}needs: \[(.*)\]$/m
    .exec(jobs.gate)?.[1]
    .split(",")
    .map((job) => job.trim());
  const checks = Object.entries(jobs)
    .filter(([job, body]) => !NOT_CHECKS.includes(job) && runsOnChecks(body))
    .map(([job]) => job);
  expect(needs?.sort()).toEqual(checks.sort());
});

it("the gate runs even when a job it needs failed or was cancelled", () => {
  expect(jobs.gate).toMatch(/if: \$\{\{ always\(\) && /);
});
