import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

const SCRIPT = path.resolve(
  import.meta.dirname,
  "../.github/scripts/serving-commit.sh",
);

const check = (traffic: object[], commits: Record<string, string>) => {
  const bin = mkdtempSync(path.join(tmpdir(), "gcloud-stub-"));
  writeFileSync(
    path.join(bin, "answers.json"),
    JSON.stringify({ service: { status: { traffic } }, commits }),
  );
  writeFileSync(
    path.join(bin, "gcloud"),
    `#!/usr/bin/env bash
if [[ $2 == services ]]; then
	jq '.service' ${bin}/answers.json
else
	jq -r --arg rev "$4" '.commits[$rev] // ""' ${bin}/answers.json
fi
`,
  );
  chmodSync(path.join(bin, "gcloud"), 0o755);
  const result = spawnSync("bash", [SCRIPT, "devserver", "new-commit"], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      REGION: "europe-west1",
      PROJECT_ID: "eggflame",
    },
    encoding: "utf8",
  });
  return { status: result.status, output: result.stdout };
};

it("passes when all traffic serves the commit", () => {
  const { status, output } = check(
    [
      { revisionName: "rev-1", percent: 0 },
      { revisionName: "rev-2", percent: 100, latestRevision: true },
    ],
    { "rev-1": "old-commit", "rev-2": "new-commit" },
  );
  expect(status).toBe(0);
  expect(output).toContain("rev-2 serves 100% of devserver traffic");
});

it("fails when traffic still serves the previous commit", () => {
  const { status, output } = check([{ revisionName: "rev-1", percent: 100 }], {
    "rev-1": "old-commit",
    "rev-2": "new-commit",
  });
  expect(status).toBe(1);
  expect(output).toContain("with commit old-commit, not new-commit");
});

it("fails when part of the traffic serves another commit", () => {
  const { status } = check(
    [
      { revisionName: "rev-1", percent: 10 },
      { revisionName: "rev-2", percent: 90 },
    ],
    { "rev-1": "old-commit", "rev-2": "new-commit" },
  );
  expect(status).toBe(1);
});

it("fails when a serving revision has no commit label", () => {
  const { status, output } = check(
    [{ revisionName: "rev-9", percent: 100 }],
    {},
  );
  expect(status).toBe(1);
  expect(output).toContain("with commit unknown");
});

it("fails when no revision gets traffic", () => {
  const { status } = check([], {});
  expect(status).toBe(1);
});
