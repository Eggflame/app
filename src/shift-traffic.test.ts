import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

const SCRIPT = path.resolve(
  import.meta.dirname,
  "../.github/scripts/shift-traffic.sh",
);

type Revision = {
  name: string;
  commit: string;
  ready: boolean;
  at: string;
  digest?: string;
};

const revision = (
  name: string,
  commit = "c1",
  ready = true,
  at = "2026-12-09T10:00:00Z",
): Revision => ({ name, commit, ready, at });

const shift = (revisions: Revision[], jobs = ["completed"]) => {
  const bin = mkdtempSync(path.join(tmpdir(), "shift-traffic-"));
  const calls = path.join(bin, "calls");
  const output = path.join(bin, "output");
  writeFileSync(calls, "");
  writeFileSync(output, "");
  writeFileSync(
    path.join(bin, "revisions.json"),
    JSON.stringify(
      revisions.map((r) => ({
        spec: {
          containers: [
            { image: `registry/devserver@${r.digest ?? "sha256:d1"}` },
          ],
        },
        metadata: {
          name: r.name,
          creationTimestamp: r.at,
          labels: { "commit-sha": r.commit },
        },
        status: {
          conditions: [{ type: "Ready", status: r.ready ? "True" : "False" }],
        },
      })),
    ),
  );
  writeFileSync(
    path.join(bin, "jobs"),
    JSON.stringify({
      jobs: jobs.map((status) => ({ name: "queue-revision", status })),
    }),
  );
  writeFileSync(
    path.join(bin, "gh"),
    `#!/usr/bin/env bash
calls=$(($(cat ${bin}/gh-calls 2>/dev/null || echo 0) + 1))
echo "$calls" > ${bin}/gh-calls
jq -r --argjson n "$calls" '.jobs |= map(.status = (if $n > 1 then "completed" else .status end))' ${bin}/jobs | jq -r "$4"
`,
  );
  writeFileSync(path.join(bin, "sleep"), "#!/usr/bin/env bash\n");
  chmodSync(path.join(bin, "sleep"), 0o755);
  writeFileSync(
    path.join(bin, "gcloud"),
    `#!/usr/bin/env bash
echo "$*" >> ${calls}
case "$2 $3" in
"docker images")
	[[ $5 == registry/devserver:c1 ]] && echo sha256:d1 ;;
"revisions list")
	commit=$(sed -n 's/.*commit-sha=\\([^ ]*\\).*/\\1/p' <<< "$*")
	jq --arg c "$commit" '[.[] | select(.metadata.labels["commit-sha"] == $c)]' ${bin}/revisions.json ;;
"services describe")
	printf '%s' '{"status":{"traffic":[{"revisionName":"devserver-00001-abc","percent":100}]}}' ;;
esac
`,
  );
  chmodSync(path.join(bin, "gh"), 0o755);
  chmodSync(path.join(bin, "gcloud"), 0o755);
  const result = spawnSync("bash", [SCRIPT, "devserver", "c1", "77"], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      REGION: "europe-west1",
      PROJECT_ID: "eggflame",
      GITHUB_REPOSITORY: "Eggflame/app",
      IMAGE: "registry/devserver",
      GITHUB_OUTPUT: output,
      GITHUB_STEP_SUMMARY: "",
    },
    encoding: "utf8",
  });
  const updates = readFileSync(calls, "utf8")
    .split("\n")
    .filter((line) => line.includes("update-traffic"));
  return {
    status: result.status,
    stdout: result.stdout,
    outputs: readFileSync(output, "utf8").trim(),
    updates,
  };
};

it("shifts all traffic to the ready revision the queue run deployed", () => {
  const { status, outputs, updates, stdout } = shift([
    revision("devserver-q77-1"),
  ]);
  expect(status).toBe(0);
  expect(updates).toEqual([
    "run services update-traffic devserver --region europe-west1 --project eggflame --to-revisions devserver-q77-1=100 --quiet",
  ]);
  expect(outputs).toBe(
    "previous_revision=devserver-00001-abc\nrevision=devserver-q77-1",
  );
  expect(stdout).toMatch(/in \d+\.\ds\./);
});

it("takes the attempt that runs the image a release promotes", () => {
  const { updates } = shift([
    {
      ...revision("devserver-q77-2", "c1", true, "2026-12-09T10:05:00Z"),
      digest: "sha256:d2",
    },
    revision("devserver-q77-1", "c1", true, "2026-12-09T10:00:00Z"),
  ]);
  expect(updates[0]).toContain("--to-revisions devserver-q77-1=100");
});

it("takes the newest attempt of the queue run", () => {
  const { updates } = shift([
    revision("devserver-q77-2", "c1", true, "2026-12-09T10:05:00Z"),
    revision("devserver-q77-1", "c1", true, "2026-12-09T10:00:00Z"),
  ]);
  expect(updates[0]).toContain("--to-revisions devserver-q77-2=100");
});

it("leaves traffic alone when no revision matches the commit and run", () => {
  for (const revisions of [
    [],
    [revision("devserver-q77-1", "c0")],
    [revision("devserver-q770-1")],
    [revision("devserver-00002-xyz")],
    [revision("devserver-q77-1", "c1", false)],
    [{ ...revision("devserver-q77-1"), digest: "sha256:d2" }],
  ]) {
    const { status, outputs, updates, stdout } = shift(revisions);
    expect(status).toBe(0);
    expect(updates).toEqual([]);
    expect(outputs).toBe("");
    expect(stdout).toContain("The deploy makes a new revision");
  }
});

it("shifts when the run has no queue-revision job to wait for", () => {
  const { updates } = shift([revision("devserver-q77-1")], []);
  expect(updates).toHaveLength(1);
});

it("waits for the queue-revision job before it looks", () => {
  const { stdout, updates } = shift(
    [revision("devserver-q77-1")],
    ["in_progress"],
  );
  expect(stdout.match(/Waiting for the queue-revision job/g)).toHaveLength(1);
  expect(updates).toHaveLength(1);
});
