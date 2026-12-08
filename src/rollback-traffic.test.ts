import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

const SCRIPT = path.resolve(
  import.meta.dirname,
  "../.github/scripts/rollback-traffic.sh",
);

const rollBack = (serving: string, previous: string, deployed: string) => {
  const bin = mkdtempSync(path.join(tmpdir(), "gcloud-stub-"));
  const calls = path.join(bin, "calls");
  writeFileSync(calls, "");
  writeFileSync(
    path.join(bin, "gcloud"),
    `#!/usr/bin/env bash
echo "$*" >> ${calls}
if [[ $3 == describe ]]; then
	printf '%s' '{"status":{"traffic":[{"revisionName":"old","percent":0},{"revisionName":"${serving}","percent":100}]}}'
fi
`,
  );
  chmodSync(path.join(bin, "gcloud"), 0o755);
  const result = spawnSync("bash", [SCRIPT, "devserver", previous, deployed], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      REGION: "europe-west1",
      PROJECT_ID: "eggflame",
      GITHUB_STEP_SUMMARY: "",
    },
    encoding: "utf8",
  });
  const updates = readFileSync(calls, "utf8")
    .split("\n")
    .filter((line) => line.includes("update-traffic"));
  return { status: result.status, output: result.stdout, updates };
};

it("sends all traffic back to the revision that served before", () => {
  const { status, updates } = rollBack("rev-2", "rev-1", "rev-2");
  expect(status).toBe(0);
  expect(updates).toEqual([
    "run services update-traffic devserver --region europe-west1 --project eggflame --to-revisions rev-1=100 --quiet",
  ]);
});

it("leaves a newer deploy alone and fails", () => {
  const { status, output, updates } = rollBack("rev-3", "rev-1", "rev-2");
  expect(status).toBe(1);
  expect(output).toContain("Rollback skipped");
  expect(updates).toEqual([]);
});

it("fails when no revision served before", () => {
  const { status, updates } = rollBack("rev-2", "", "rev-2");
  expect(status).toBe(1);
  expect(updates).toEqual([]);
});

it("fails when the deploy made no new revision", () => {
  const { status, updates } = rollBack("rev-2", "rev-2", "rev-2");
  expect(status).toBe(1);
  expect(updates).toEqual([]);
});
