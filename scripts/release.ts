export type Release = { tagName: string; isDraft: boolean };

export type Run = {
  databaseId: number;
  headSha: string;
  status: string;
  conclusion: string;
};

export type Job = {
  name: string;
  conclusion: string;
  steps?: { name: string; conclusion: string }[];
};

type DevserverRun = Run & { jobs: Job[] };

const VERSION = /^v(\d+)\.(\d+)\.(\d+)$/;
const HOTFIX_BRANCH = /^hotfix\/(v\d+\.\d+\.\d+)$/;

const parts = (tag: string) => (VERSION.exec(tag) ?? []).slice(1).map(Number);

const newestFirst = (a: string, b: string) => {
  const [left, right] = [parts(a), parts(b)];
  const index = left.findIndex((part, i) => part !== right[i]);
  return index === -1 ? 0 : right[index] - left[index];
};

export const publishedVersions = (releases: Release[]) =>
  releases
    .filter((release) => !release.isDraft && VERSION.test(release.tagName))
    .map((release) => release.tagName)
    .sort(newestFirst);

export const pickBase = (
  releases: Release[],
  productionRuns: (tag: string) => Run[],
) => {
  for (const tag of publishedVersions(releases)) {
    const runs = productionRuns(tag);
    if (runs.some((run) => run.conclusion === "success")) return tag;
    if (runs.length === 0 || runs.some((run) => run.status !== "completed")) {
      throw new Error(
        `${tag} has no finished production run, so what production runs is unknown. Wait for the run, or pass --base with the tag the maintainer says production runs.`,
      );
    }
  }
  throw new Error("No published release has a passed production run.");
};

export const pickVersion = ({
  releases,
  tags,
  hotfixBranch,
  requested,
}: {
  releases: Release[];
  tags: string[];
  hotfixBranch?: string;
  requested?: string;
}) => {
  const taken = [
    ...publishedVersions(releases),
    ...tags.filter((tag) => VERSION.test(tag)),
  ].sort(newestFirst);
  const [major, minor, patch] = parts(taken[0] ?? "v0.0.0");
  const version =
    requested ??
    (hotfixBranch && HOTFIX_BRANCH.exec(hotfixBranch)?.[1]) ??
    `v${major}.${minor}.${patch + 1}`;
  if (!VERSION.test(version)) throw new Error(`${version} is not vX.Y.Z.`);
  if (taken.includes(version)) {
    throw new Error(`${version} exists. Never move or reuse a published tag.`);
  }
  if (releases.some((r) => r.isDraft && r.tagName === version)) {
    throw new Error(
      `A draft for ${version} exists. Ask the maintainer to publish or delete it.`,
    );
  }
  return version;
};

export const isHotfixBranch = (target: string) => HOTFIX_BRANCH.test(target);

const jobId = (job: Job) => job.name.split(" / ")[0].replace(/ \(.*\)$/, "");

const passed = (jobs: Job[], id: string) => {
  const matching = jobs.filter((job) => jobId(job) === id);
  return (
    matching.length > 0 && matching.every((job) => job.conclusion === "success")
  );
};

export const rolledBack = (jobs: Job[]) =>
  jobs.some(
    (job) =>
      jobId(job) === "app-rollback" &&
      (job.conclusion === "success" || job.conclusion === "failure"),
  );

export const refuseUnhealthy = (
  commits: string[],
  pushRuns: DevserverRun[],
) => {
  if (!pushRuns.some((run) => run.headSha === commits[0])) {
    throw new Error(`${commits[0]} has no devserver run, so it is unchecked.`);
  }
  let blockers: { run: DevserverRun; needs: string[] }[] = [];
  for (const sha of [...commits].reverse()) {
    for (const run of pushRuns.filter((r) => r.headSha === sha)) {
      if (run.status !== "completed") {
        throw new Error(
          `The devserver run of ${sha} is still running. Wait: gh run watch ${run.databaseId} --exit-status`,
        );
      }
      if (run.conclusion === "success") {
        blockers = blockers.filter(
          (blocker) => !blocker.needs.every((id) => passed(run.jobs, id)),
        );
      }
      const back = rolledBack(run.jobs);
      if (back || run.conclusion === "failure") {
        const failed = run.jobs
          .filter((job) => job.conclusion === "failure")
          .map(jobId);
        blockers.push({
          run,
          needs: back ? [...failed, "app-deploy-check"] : failed,
        });
      }
    }
  }
  const [blocker] = blockers;
  if (!blocker) return;
  const { headSha, databaseId, jobs } = blocker.run;
  throw new Error(
    rolledBack(jobs)
      ? `The devserver rolled back ${headSha} (run ${databaseId}) and no later run passed. Do not release it or a later commit.`
      : `The devserver run ${databaseId} of ${headSha} failed and no later run passed it. Report the failure; do not release around it.`,
  );
};

export const verified = (run: DevserverRun) => {
  if (run.conclusion !== "success" || rolledBack(run.jobs)) return false;
  if (passed(run.jobs, "e2e-after-deploy")) return true;
  const ranE2e = run.jobs.some((job) => jobId(job) === "e2e-after-deploy");
  return !ranE2e && passed(run.jobs, "app-deploy");
};

export const refuseUnverified = ({
  commits,
  base,
  pushRuns,
  appChanged,
  laterVerified,
}: {
  commits: string[];
  base: string;
  pushRuns: DevserverRun[];
  appChanged: (from: string, to: string) => boolean;
  laterVerified: () => string | undefined;
}) => {
  const [target] = commits;
  const nearest =
    commits.find((sha) =>
      pushRuns.some((run) => run.headSha === sha && verified(run)),
    ) ?? base;
  if (nearest === target || !appChanged(nearest, target)) return;
  const ran = pushRuns
    .filter((run) => run.headSha === target)
    .map((run) => run.conclusion || run.status);
  const later = laterVerified();
  throw new Error(
    `${target} changes what the devserver deploys, and its devserver runs on main (${ran.join(", ") || "none"}) never passed the full e2e suite after a deploy. ${
      later
        ? `Release ${later} instead: it is the nearest later commit that passed.`
        : "No later commit has passed yet. Wait for one, then release it."
    }`,
  );
};

const addedLines = (diff: string) =>
  diff
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
    .map((line) => line.slice(1));

export const envReads = (text: string) =>
  [...text.matchAll(/process\.env(?:\.|\[["'])([A-Z][A-Z0-9_]*)/g)].map(
    (match) => match[1],
  );

const unique = (values: string[]) => [...new Set(values)].sort();

const eventNames = (source: string) =>
  [...source.matchAll(/"([a-z0-9_]+(?:\.[^".]+)+)"/g)].map((match) => match[1]);

export const productionChanges = ({
  envExampleDiff,
  sourceDiff,
  baseReads,
  scripts,
  packageJson,
  baseEvents,
  events,
  files,
}: {
  envExampleDiff: string;
  sourceDiff: string;
  baseReads: string;
  scripts: string;
  packageJson: string;
  baseEvents: string;
  events: string;
  files: string[];
}) => {
  const documented = addedLines(envExampleDiff).flatMap(
    (line) => /^(?:#\s*)?([A-Z][A-Z0-9_]*)=/.exec(line)?.[1] ?? [],
  );
  const known = new Set(envReads(baseReads));
  const read = envReads(addedLines(sourceDiff).join("\n")).filter(
    (name) => !known.has(name),
  );

  const commands: [string, string][] = Object.entries(
    JSON.parse(packageJson).scripts,
  );
  const changedScripts = scripts
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("\t"))
    .filter(([, file]) => !file.endsWith(".test.ts"))
    .map(([status, file]) => {
      const name = commands.find(([, command]) => command.endsWith(file))?.[0];
      return `${status === "A" ? "new" : "changed"} ${name ? `pnpm ${name}` : file}`;
    });

  const before = new Set(eventNames(baseEvents));
  const after = new Set(eventNames(events));

  return {
    env: unique([...documented, ...read]),
    scripts: changedScripts,
    addedEvents: unique([...after].filter((name) => !before.has(name))),
    removedEvents: unique([...before].filter((name) => !after.has(name))),
    infrastructure: files.filter((file) =>
      /^\.github\/workflows\/|Dockerfile$|^next\.config\.ts$|^docs\/engineering\/releasing\.md$/.test(
        file,
      ),
    ),
  };
};

export const draftArgs = ({
  version,
  sha,
  base,
  hotfixBranch,
}: {
  version: string;
  sha: string;
  base: string;
  hotfixBranch?: string;
}) => [
  "release",
  "create",
  version,
  "--draft",
  "--target",
  sha,
  "--title",
  version,
  "--generate-notes",
  "--notes-start-tag",
  base,
  ...(hotfixBranch
    ? [
        "--notes",
        `Hotfix on top of ${base}, cut from \`${hotfixBranch}\`, not from \`main\`.`,
      ]
    : []),
];

export const deploySource = (job: Job) => {
  const built = job.steps?.some(
    (step) =>
      step.name === "Build and Push Container" && step.conclusion === "success",
  );
  if (!built) return "promoted the devserver image";
  return jobId(job) === "app-deploy"
    ? "built from source because its devserver image was missing (report this)"
    : "built from source (normal)";
};

export const releaseTaskChanges = (nameStatus: string) =>
  nameStatus
    .split("\n")
    .map((line) => line.split("\t"))
    .filter(([, file]) =>
      /^src\/release-tasks\/\d{4}-[^/]+\.ts$/.test(file ?? ""),
    )
    .map(([status, file]) => {
      const id = file.replace(/^src\/release-tasks\/|\.ts$/g, "");
      return status === "A"
        ? `${id}: release-tasks runs it after the approval`
        : `${id}: changed or removed, so release-tasks stops if it finished on production. Restore the file.`;
    });

/** The money paths of `AGENTS.md`, word for word. A release that changes one, or the release's own gate, waits for an approval. */
export const MONEY_PATHS_DOC =
  "`src/features/{payouts,invoices,self-billed-invoices,money-reconciler}/`, every `stripe.ts` and `webhooks.ts`, `src/app/api/stripe/`, `src/api/routes/{invoices,payouts}.ts`, `src/features/campaigns/{draft-invoice,invoice-totals,replacement-invoice}.ts`, `src/lib/money.ts`, `src/lib/stripe-webhook.ts`, `src/lib/stripe-idempotency.ts`, `src/config/money.ts`, `src/config/stripe-api-version.ts`";

const MONEY_PATHS = [
  /^src\/features\/(payouts|invoices|self-billed-invoices|money-reconciler)\//,
  /(^|\/)stripe\.ts$/,
  /(^|\/)webhooks\.ts$/,
  /^src\/app\/api\/stripe\//,
  /^src\/api\/routes\/(invoices|payouts)\.ts$/,
  /^src\/features\/campaigns\/(draft-invoice|invoice-totals|replacement-invoice)\.ts$/,
  /^src\/lib\/(money|stripe-webhook|stripe-idempotency)\.ts$/,
  /^src\/config\/(money|stripe-api-version)\.ts$/,
];

/** The release's own gate: a change here could weaken the approval it runs under. */
const RELEASE_GATE_PATHS = [
  /^\.github\/workflows\/(production|release-job|deploy-cloud-run)\.yaml$/,
  /^\.github\/(scripts|actions)\//,
  /^scripts\/(release|refuse-)[\w-]*\.ts$/,
  /^src\/scripts\//,
  /^src\/release-tasks\//,
  /^release-job\.Dockerfile$/,
];

export const touchesMoney = (files: string[]) =>
  files.some((file) =>
    [...MONEY_PATHS, ...RELEASE_GATE_PATHS].some((path) => path.test(file)),
  );
