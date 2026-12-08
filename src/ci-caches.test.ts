import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const CACHE_WRITERS = [
  /actions\/cache@/,
  /actions\/cache\/save@/,
  /^\s*cache: ["']?(npm|pnpm|yarn|true)\b/m,
  /package-manager-cache: true/,
  /type=gha/,
];

const jobsOf = (workflow: string) => {
  const body = workflow.slice(workflow.indexOf("\njobs:\n"));
  const parts = body.split(/^ {4}([\w-]+):$/m).slice(1);
  const jobs: Record<string, string> = {};
  for (let i = 0; i < parts.length; i += 2) jobs[parts[i]] = parts[i + 1];
  if (Object.keys(jobs).length === 0) throw new Error("no jobs found");
  return jobs;
};

const workflows = readdirSync(path.join(ROOT, ".github/workflows")).map(
  (file) => `.github/workflows/${file}`,
);
const actions = readdirSync(path.join(ROOT, ".github/actions")).map(
  (dir) => `.github/actions/${dir}/action.yml`,
);

describe("CI caches", () => {
  it.each(
    workflows.flatMap((file) =>
      Object.entries(jobsOf(read(file)))
        .filter(
          ([job]) => !(file.endsWith("devserver.yaml") && job === "cache"),
        )
        .map(([job, text]) => [`${file} ${job}`, text] as const),
    ),
  )("%s never saves a cache", (_name, text) => {
    for (const writer of CACHE_WRITERS) expect(text).not.toMatch(writer);
  });

  it.each(actions)("%s never saves a cache", (file) => {
    for (const writer of CACHE_WRITERS) expect(read(file)).not.toMatch(writer);
  });

  it("saves caches only from main pushes and the weekly schedule", () => {
    expect(jobsOf(read(".github/workflows/devserver.yaml")).cache).toMatch(
      /^ {8}if: github\.event_name == 'schedule' \|\| \(github\.event_name == 'push' && needs\.changes\.outputs\.cache == 'true'\)$/m,
    );
  });

  it("turns off the implicit setup-node cache", () => {
    expect(read(".github/actions/setup-pnpm/action.yml")).toMatch(
      /package-manager-cache: false/,
    );
  });

  it("runs E2E on the bare runner, not in a container", () => {
    expect(jobsOf(read(".github/workflows/devserver.yaml")).e2e).not.toMatch(
      /^\s*container:/m,
    );
  });
});
