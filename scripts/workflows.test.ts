import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const FORK_GUARD = [
  "github.event.pull_request.head.repo.full_name == github.repository",
  "github.event.pull_request.user.login != 'dependabot[bot]'",
];
const NON_PR_EVENT =
  /^github\.event_name == '(push|schedule|workflow_dispatch|merge_group)'$/;

type Job = {
  if?: string;
  environment?: unknown;
  permissions?: string | Record<string, string>;
  secrets?: unknown;
};
type Workflow = {
  on: string | string[] | Record<string, unknown>;
  permissions?: Job["permissions"];
  jobs: Record<string, Job>;
};

const dir = join(import.meta.dirname, "..", ".github", "workflows");
const workflows = readdirSync(dir)
  .filter((name) => name.endsWith(".yaml") || name.endsWith(".yml"))
  .map((name) => ({
    name,
    workflow: parse(readFileSync(join(dir, name), "utf8")) as Workflow,
  }));

const triggers = (on: Workflow["on"]) =>
  typeof on === "string" ? [on] : Array.isArray(on) ? on : Object.keys(on);

const splitTopLevel = (expression: string, operator: "&&" | "||") => {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expression.length; i++) {
    const char = expression[i];
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (depth === 0 && expression.startsWith(operator, i)) {
      parts.push(expression.slice(start, i));
      start = i + operator.length;
      i += operator.length - 1;
    }
  }
  parts.push(expression.slice(start));
  return parts.map((part) => part.trim());
};

const unwrap = (expression: string): string => {
  const trimmed = expression
    .trim()
    .replace(/^\$\{\{([\s\S]*)\}\}$/, "$1")
    .trim();
  if (!trimmed.startsWith("(") || !trimmed.endsWith(")")) return trimmed;
  let depth = 0;
  for (let i = 0; i < trimmed.length - 1; i++) {
    if (trimmed[i] === "(") depth++;
    if (trimmed[i] === ")") depth--;
    if (depth === 0) return trimmed;
  }
  return unwrap(trimmed.slice(1, -1));
};

const blocksForks = (condition: string | undefined): boolean => {
  if (!condition) return false;
  return splitTopLevel(unwrap(condition), "||").every((term) => {
    const conjuncts = splitTopLevel(unwrap(term), "&&").map(unwrap);
    return (
      FORK_GUARD.every((guard) => conjuncts.includes(guard)) ||
      conjuncts.some((conjunct) => NON_PR_EVENT.test(conjunct)) ||
      conjuncts.some(
        (conjunct) => conjunct !== unwrap(term) && blocksForks(conjunct),
      )
    );
  });
};

const writesIdToken = (permissions: Job["permissions"]) =>
  permissions === "write-all" ||
  (typeof permissions === "object" && permissions["id-token"] === "write");

const isPrivileged = (job: Job, workflow: Workflow) =>
  writesIdToken(job.permissions ?? workflow.permissions) ||
  job.secrets !== undefined ||
  job.environment !== undefined;

describe("blocksForks", () => {
  it("accepts the fork guard with more conditions", () => {
    expect(
      blocksForks(
        `${FORK_GUARD.join(" && ")} && needs.changes.outputs.app_deploy == 'true'`,
      ),
    ).toBe(true);
  });

  it("accepts a job that runs only on a non-PR event", () => {
    expect(blocksForks("github.event_name == 'push' && x == 'true'")).toBe(
      true,
    );
    expect(
      blocksForks("github.event_name == 'merge_group' && x == 'true'"),
    ).toBe(true);
    expect(
      blocksForks(
        `github.event_name == 'workflow_dispatch' || (${FORK_GUARD.join(" && ")})`,
      ),
    ).toBe(true);
  });

  it("rejects a job without a condition", () => {
    expect(blocksForks(undefined)).toBe(false);
  });

  it("rejects a job that checks only for a pull request", () => {
    expect(blocksForks("github.event_name == 'pull_request'")).toBe(false);
  });

  it("rejects a guard that an OR branch bypasses", () => {
    expect(blocksForks(`${FORK_GUARD.join(" && ")} || x == 'true'`)).toBe(
      false,
    );
  });

  it("rejects half of the guard", () => {
    expect(blocksForks(`${FORK_GUARD[1]} && x == 'true'`)).toBe(false);
  });
});

describe("workflows", () => {
  it.each(workflows)(
    "$name never runs fork code with repo privileges",
    ({ workflow }) => {
      expect(triggers(workflow.on)).not.toContain("pull_request_target");
      expect(triggers(workflow.on)).not.toContain("workflow_run");
    },
  );

  const prJobs = workflows
    .filter(({ workflow }) => triggers(workflow.on).includes("pull_request"))
    .flatMap(({ name, workflow }) =>
      Object.entries(workflow.jobs)
        .filter(([, job]) => isPrivileged(job, workflow))
        .map(([id, job]) => ({ label: `${name} ${id}`, job })),
    );

  it("finds the preview deploy among the privileged PR jobs", () => {
    expect(prJobs.map(({ label }) => label)).toContain(
      "devserver.yaml preview",
    );
    expect(prJobs.map(({ label }) => label)).toContain("preview.yaml deploy");
    expect(prJobs.map(({ label }) => label)).toContain(
      "preview-cleanup.yaml sweep",
    );
  });

  it("deploys a preview only for a PR with the preview label", () => {
    const label =
      "contains(github.event.pull_request.labels.*.name, 'preview')";
    const devserver = workflows.find(({ name }) => name === "devserver.yaml");
    const preview = workflows.find(({ name }) => name === "preview.yaml");
    expect(devserver?.workflow.jobs.preview.if).toContain(label);
    expect(preview?.workflow.jobs.deploy.if).toContain(label);
    expect(preview?.workflow.jobs.deploy.if).toContain(
      "github.event.label.name == 'preview'",
    );
    expect(preview?.workflow.jobs.deploy.if).toContain(
      "github.event.pull_request.state == 'open'",
    );
  });

  it.each(prJobs)(
    "$label gets credentials only for a PR from this repo",
    ({ job }) => {
      expect(blocksForks(job.if)).toBe(true);
    },
  );

  it("gives credentials in the merge queue only to the devserver revision without traffic", () => {
    const queueJobs = workflows.flatMap(({ name, workflow }) =>
      triggers(workflow.on).includes("merge_group")
        ? Object.entries(workflow.jobs)
            .filter(
              ([, job]) =>
                isPrivileged(job, workflow) &&
                !blocksForks(job.if?.replace(/merge_group/g, "pull_request")),
            )
            .map(([id]) => `${name} ${id}`)
        : [],
    );
    expect(queueJobs).toEqual(["devserver.yaml queue-revision"]);
  });

  it("checks the redirect service before a merge and deploys it on a merge that changes it", () => {
    const jobs = workflows.find(({ name }) => name === "devserver.yaml")
      ?.workflow.jobs as Record<string, Job & { needs?: string | string[] }>;
    const changed = "needs.changes.outputs.redirect == 'true'";
    expect(jobs["redirect-quality"].if).toBe(
      `(github.event_name == 'pull_request' || github.event_name == 'merge_group') && ${changed}`,
    );
    expect(jobs["redirect-deploy"].if).toBe(
      `github.event_name == 'push' && ${changed}`,
    );
    expect(jobs["redirect-deploy"].needs).toBe("changes");
  });

  type CallerJob = Job & {
    needs?: string | string[];
    uses?: string;
    with?: Record<string, string>;
  };
  const jobsOf = (file: string) =>
    workflows.find(({ name }) => name === file)?.workflow.jobs as Record<
      string,
      CallerJob
    >;
  const production = jobsOf("production.yaml");
  const devserver = jobsOf("devserver.yaml");

  describe("release gates", () => {
    it("run before every production deploy, only for a release tag", () => {
      const gates = production["release-gates"];
      expect(gates.uses).toBe("./.github/workflows/release-job.yaml");
      expect(gates.with?.environment).toBe("release-check");
      expect(gates.with?.phase).toBe("gates");
      expect(gates.needs).toContain("require-tag");
      const deploys = Object.entries(production)
        .filter(([, job]) => job.uses?.endsWith("deploy-cloud-run.yaml"))
        .map(([id, job]) => [id, job.needs]);
      expect(deploys.length).toBeGreaterThan(0);
      for (const [, needs] of deploys) {
        expect(needs).toContain("release-gates");
      }
    });

    it("rehearse on the devserver only for a push to main", () => {
      const gates = devserver["release-gates"];
      expect(gates.if).toBe(
        "github.event_name == 'push' && github.ref == 'refs/heads/main'",
      );
      expect(gates.uses).toBe("./.github/workflows/release-job.yaml");
      expect(gates.with?.environment).toBe("release-check-dev");
    });

    it("never read the database with the app's own user", () => {
      for (const jobs of [production, devserver]) {
        expect(jobs["release-gates"].with?.secrets).toMatch(
          /^DATABASE_URL=projects\/\d+\/secrets\/(PROD|DEV)_MONGODB_RELEASE_READONLY_URI:latest$/,
        );
      }
    });
  });

  describe("release webhook sync", () => {
    it("Production uses only a live restricted key that may write only webhook endpoints, and the devserver uses only a test-mode key.", () => {
      expect(production["release-sync"].with).toEqual({
        environment: "release-sync",
        job: "release-sync",
        phase: "sync-webhooks",
        run_as: "run-release-sync-prod@eggflame.iam.gserviceaccount.com",
        secrets:
          "STRIPE_API_KEY=projects/431240483292/secrets/PROD_STRIPE_WEBHOOK_SYNC_KEY:latest",
        env_vars: "STRIPE_KEY_MODE=live",
      });
      expect(devserver["release-sync"].with).toEqual({
        environment: "release-sync-dev",
        job: "release-sync-dev",
        phase: "sync-webhooks",
        run_as: "run-release-sync-dev@eggflame.iam.gserviceaccount.com",
        secrets:
          "STRIPE_API_KEY=projects/431240483292/secrets/SANDBOX_STRIPE_WEBHOOK_SYNC_KEY:latest",
        env_vars: "STRIPE_KEY_MODE=test",
      });
      for (const jobs of [production, devserver]) {
        expect(jobs["release-gates"].with?.secrets).not.toMatch(/STRIPE/);
        expect(jobs["release-gates"].with?.env_vars).toBeUndefined();
      }
    });

    it("runs after the approval and before every production deploy", () => {
      expect(production["release-sync"].needs).toBe("release-approve");
      expect(production["release-sync"].uses).toBe(
        "./.github/workflows/release-job.yaml",
      );
      const deploys = Object.values(production).filter((job) =>
        job.uses?.endsWith("deploy-cloud-run.yaml"),
      );
      expect(deploys.length).toBeGreaterThan(0);
      for (const { needs } of deploys) {
        expect(needs).toContain("release-sync");
      }
    });

    it("rehearses on the devserver only for a push to main", () => {
      expect(devserver["release-sync"].if).toBe(
        "github.event_name == 'push' && github.ref == 'refs/heads/main'",
      );
      expect(devserver["release-sync"].needs).toBe("release-plan");
    });
  });

  describe("release tasks", () => {
    const PLAN_EXECUTION = `\${{ ${"needs.release-plan.outputs.execution"} }}`;
    type Step = { run?: string; uses?: string; env?: Record<string, string> };
    const all = (needs: string | string[] | undefined) =>
      typeof needs === "string" ? [needs] : (needs ?? []);
    const deploys = Object.values(production).filter((job) =>
      job.uses?.endsWith("deploy-cloud-run.yaml"),
    );
    const steps = (job: CallerJob) =>
      (job as CallerJob & { steps?: Step[] }).steps ?? [];

    it("No task writes before you approve the dry-run plan of every pending task.", () => {
      const runs = Object.entries(production).filter(
        ([, job]) => job.with?.phase === "tasks-run",
      );
      expect(runs.map(([id]) => id)).toEqual(["release-tasks"]);
      const tasks = production["release-tasks"];
      expect(all(tasks.needs)).toEqual(
        expect.arrayContaining(["release-plan", "release-approve"]),
      );
      expect(tasks.with?.plan_job).toBe("release-plan");
      expect(tasks.with?.plan_execution).toBe(PLAN_EXECUTION);
      expect(production["release-plan"].with).toMatchObject({
        job: "release-plan",
        phase: "tasks-plan",
        environment: "release-check",
        secrets:
          "DATABASE_URL=projects/431240483292/secrets/PROD_MONGODB_RELEASE_READONLY_URI:latest",
      });
      expect(production["release-plan"].needs).toBe("require-tag");

      const approve = production["release-approve"];
      expect(approve.environment).toBe("release-approval");
      expect(approve.uses).toBeUndefined();
      expect(approve.permissions).toEqual({});
      expect(all(approve.needs).sort()).toEqual([
        "refuse-rolled-back",
        "refuse-unverified",
        "release-approval-check",
        "release-gates",
        "release-plan",
      ]);
      expect(steps(approve).every((step) => !step.uses)).toBe(true);
      expect(
        steps(production["release-approval-check"]).map(({ run }) => run),
      ).toEqual([expect.stringContaining("environments/release-approval")]);

      const job = workflows.find(({ name }) => name === "release-job.yaml")
        ?.workflow.jobs.run as Job & { steps: (Step & { id?: string })[] };
      const run = job.steps.find(({ id }) => id === "run");
      expect(run?.run).toContain(
        'if [[ $PHASE == tasks-run ]]; then\n    PLAN_DIGEST=$(.github/scripts/release-plan.sh digest "$PLAN_JOB" "$PLAN_EXECUTION")',
      );
    });

    it("A failed task stops the release before the deploy.", () => {
      expect(deploys.length).toBeGreaterThan(0);
      for (const { needs } of deploys) {
        expect(all(needs)).toEqual(
          expect.arrayContaining([
            "release-gates",
            "release-plan",
            "release-approve",
            "release-sync",
            "release-tasks",
          ]),
        );
      }
      const gating = new Set(deploys.flatMap(({ needs }) => all(needs)));
      for (const job of [
        ...deploys,
        ...[...gating].map((id) => production[id]),
      ]) {
        expect(job.if ?? "").not.toMatch(
          /always\(\)|cancelled\(\)|failure\(\)/,
        );
      }
    });

    it("rehearse on the devserver for a push to main, after the plan and without an approval", () => {
      const main =
        "github.event_name == 'push' && github.ref == 'refs/heads/main'";
      expect(devserver["release-plan"].if).toBe(main);
      expect(devserver["release-plan"].needs).toBe("release-gates");
      expect(devserver["release-tasks"].if).toBe(main);
      expect(devserver["release-tasks"].needs).toBe("release-plan");
      expect(devserver["release-tasks"].with).toEqual({
        environment: "release-tasks-dev",
        job: "release-tasks-dev",
        phase: "tasks-run",
        run_as: "run-release-tasks-dev@eggflame.iam.gserviceaccount.com",
        secrets:
          "DATABASE_URL=projects/431240483292/secrets/DEV_MONGODB_RELEASE_TASKS_URI:latest",
        plan_job: "release-plan-dev",
        plan_execution: PLAN_EXECUTION,
      });
      expect(devserver["release-plan"].with?.job).toBe("release-plan-dev");
      expect(devserver["release-plan"].with?.secrets).toBe(
        "DATABASE_URL=projects/431240483292/secrets/DEV_MONGODB_RELEASE_READONLY_URI:latest",
      );
    });

    it("write only with the tasks' own database user, in their own environment", () => {
      expect(production["release-tasks"].with).toMatchObject({
        environment: "release-tasks",
        run_as: "run-release-tasks-prod@eggflame.iam.gserviceaccount.com",
        secrets:
          "DATABASE_URL=projects/431240483292/secrets/PROD_MONGODB_RELEASE_TASKS_URI:latest",
      });
      for (const jobs of [production, devserver]) {
        const users = Object.entries(jobs)
          .filter(([, job]) => job.with?.secrets?.includes("RELEASE_TASKS_URI"))
          .map(([id]) => id);
        expect(users).toEqual(["release-tasks"]);
      }
    });
  });

  describe("smoke checks after a production deploy", () => {
    type SmokeJob = Job & {
      needs?: string[];
      "continue-on-error"?: unknown;
      steps: {
        id?: string;
        if?: string;
        run?: string;
        uses?: string;
        env?: Record<string, string>;
        "continue-on-error"?: unknown;
      }[];
    };
    const jobs = workflows.find(({ name }) => name === "production.yaml")
      ?.workflow.jobs as Record<string, SmokeJob>;
    const smoke = jobs.smoke;
    const expression = (body: string) => `\${{ ${body} }}`;
    const step = (id: string) => smoke.steps.find((each) => each.id === id);

    it("run after both deploys, each check only for a deploy that passed", () => {
      expect(smoke.needs).toEqual(["app-deploy", "redirect-deploy"]);
      expect(smoke.if).toBe(
        expression(
          "!cancelled() && (needs.app-deploy.result == 'success' || needs.redirect-deploy.result == 'success')",
        ),
      );
      for (const [id, deploy, script] of [
        [
          "login",
          "app-deploy",
          "check-response.sh https://app.eggflame.com/login 200",
        ],
        ["health", "app-deploy", "check-health.sh https://app.eggflame.com"],
        [
          "redirect",
          "redirect-deploy",
          "check-response.sh https://go.eggflame.com/",
        ],
      ]) {
        expect(step(id)?.if).toBe(
          expression(`!cancelled() && needs.${deploy}.result == 'success'`),
        );
        expect(step(id)?.run).toContain(`scripts/${script}`);
      }
    });

    it("have no write credentials", () => {
      expect(smoke.permissions).toEqual({ contents: "read" });
      expect(smoke.environment).toBeUndefined();
      expect(smoke.secrets).toBeUndefined();
      expect(JSON.stringify(smoke)).not.toMatch(/secrets\.|github\.token/);
    });

    it("never run a rollback, only print one, and fail the run", () => {
      expect(smoke.steps.flatMap((each) => each.uses ?? [])).toEqual([
        expect.stringMatching(/^actions\/checkout@/),
      ]);
      const scripts = smoke.steps.flatMap(
        (each) => each.run?.split(" ")[0] ?? [],
      );
      expect(scripts).toEqual([
        "scripts/check-response.sh",
        "scripts/check-health.sh",
        "scripts/check-response.sh",
        ".github/scripts/print-rollback.sh",
        ".github/scripts/print-rollback.sh",
      ]);
      expect(smoke["continue-on-error"]).toBeUndefined();
      for (const each of smoke.steps) {
        expect(each["continue-on-error"]).toBeUndefined();
      }
    });

    it("print the rollback of the service whose check failed, to the revision that served before", () => {
      const printed = smoke.steps
        .filter((each) => each.run?.includes("print-rollback.sh"))
        .map((each) => [each.if, each.env?.PREVIOUS, each.run]);
      expect(printed).toEqual([
        [
          expression(
            "!cancelled() && (steps.login.outcome == 'failure' || steps.health.outcome == 'failure')",
          ),
          expression("needs.app-deploy.outputs.previous_revision"),
          '.github/scripts/print-rollback.sh production "$PREVIOUS"',
        ],
        [
          expression("!cancelled() && steps.redirect.outcome == 'failure'"),
          expression("needs.redirect-deploy.outputs.previous_revision"),
          '.github/scripts/print-rollback.sh redirect "$PREVIOUS"',
        ],
      ]);
      expect(jobs["app-deploy"]).toHaveProperty("with.service", "production");
      expect(jobs["redirect-deploy"]).toHaveProperty(
        "with.service",
        "redirect",
      );
    });

    it("know the revision that served before every deploy, also without a rollback point", () => {
      const deploy = parse(
        readFileSync(join(dir, "deploy-cloud-run.yaml"), "utf8"),
      ) as { jobs: { deploy: SmokeJob } };
      const serving = deploy.jobs.deploy.steps.find(
        (each) => each.id === "serving",
      );
      expect(serving).toBeDefined();
      expect(serving?.if).toBeUndefined();
    });
  });

  it("Every release-job phase reuses one of the three account sets, so a new check needs no new account, key or database user.", () => {
    const sets = new Set([
      "release-check run-release-prod DATABASE_URL=PROD_MONGODB_RELEASE_READONLY_URI",
      "release-sync run-release-sync-prod STRIPE_API_KEY=PROD_STRIPE_WEBHOOK_SYNC_KEY",
      "release-tasks run-release-tasks-prod DATABASE_URL=PROD_MONGODB_RELEASE_TASKS_URI",
      "release-check-dev run-release-dev DATABASE_URL=DEV_MONGODB_RELEASE_READONLY_URI",
      "release-sync-dev run-release-sync-dev STRIPE_API_KEY=SANDBOX_STRIPE_WEBHOOK_SYNC_KEY",
      "release-tasks-dev run-release-tasks-dev DATABASE_URL=DEV_MONGODB_RELEASE_TASKS_URI",
    ]);
    for (const jobs of [production, devserver]) {
      for (const [id, job] of Object.entries(jobs)) {
        if (job.uses !== "./.github/workflows/release-job.yaml") continue;
        const { environment, run_as, secrets } = job.with ?? {};
        const used = [
          environment,
          run_as?.split("@")[0],
          secrets?.replace(/projects\/\d+\/secrets\/([^:]+):latest/, "$1"),
        ].join(" ");
        expect(
          sets.has(used),
          `${id} runs as "${used}". Give a new phase the set of the phase it is most like: database reads before the approval with the gates, Stripe with the webhook sync (add a permission to its key), database writes with the tasks. See docs/engineering/releasing.md.`,
        ).toBe(true);
      }
    }
  });

  describe("release job image", () => {
    type Step = { id?: string; name?: string; if?: string; run?: string };
    const jobs = workflows.find(({ name }) => name === "release-job.yaml")
      ?.workflow as Workflow & {
      env: Record<string, string>;
      jobs: Record<string, Job & { needs?: string; steps: Step[] }>;
    };

    it("Every phase of a commit runs one image: a phase builds it only when no earlier phase or devserver run pushed it.", () => {
      expect(jobs.env.IMAGE).toBe(
        "europe-west1-docker.pkg.dev/eggflame/app/release-job",
      );
      expect(jobs.jobs.run.needs).toBe("image");
      const find = jobs.jobs.image.steps.find(({ id }) => id === "find");
      expect(find?.run).toContain('--filter "tags:$GITHUB_SHA"');
      const build = jobs.jobs.run.steps.find(({ run }) =>
        run?.startsWith("docker build"),
      );
      expect(build?.if).toBe("needs.image.outputs.digest == ''");
    });

    it("A phase builds before any credentials exist.", () => {
      const steps = jobs.jobs.run.steps as (Step & { uses?: string })[];
      const build = steps.findIndex(({ run }) =>
        run?.startsWith("docker build"),
      );
      const auth = steps.findIndex(({ uses }) =>
        uses?.startsWith("google-github-actions/auth@"),
      );
      expect(build).toBeGreaterThan(-1);
      expect(build).toBeLessThan(auth);
      expect(
        (jobs.jobs.image.steps as (Step & { uses?: string })[]).some(
          ({ uses, run }) =>
            uses?.startsWith("actions/checkout@") ||
            run?.startsWith("docker build"),
        ),
      ).toBe(false);
    });
  });

  describe("webhook delivery smoke check", () => {
    const expression = (body: string) => `\${{ ${body} }}`;

    it("The devserver check uses the webhook sync's key, account and environment, and no other job but the sync holds that key.", () => {
      expect(devserver["smoke-webhooks"].with).toEqual({
        environment: "release-sync-dev",
        job: "release-smoke-dev",
        phase: "smoke-webhooks",
        run_as: "run-release-sync-dev@eggflame.iam.gserviceaccount.com",
        secrets:
          "STRIPE_API_KEY=projects/431240483292/secrets/SANDBOX_STRIPE_WEBHOOK_SYNC_KEY:latest",
        env_vars: "STRIPE_KEY_MODE=test",
      });
      const users = (jobs: Record<string, CallerJob>) =>
        Object.entries(jobs)
          .filter(([, job]) => job.with?.secrets?.includes("WEBHOOK_SYNC_KEY"))
          .map(([id]) => id);
      expect(users(production)).toEqual(["release-sync"]);
      expect(users(devserver)).toEqual(["release-sync", "smoke-webhooks"]);
    });

    it("A release does not wait for webhook traffic: only the devserver runs the check, after a push to main that deployed", () => {
      expect(
        Object.values(production).map((job) => job.with?.phase),
      ).not.toContain("smoke-webhooks");
      expect(devserver["smoke-webhooks"].needs).toBe("app-deploy-check");
      expect(devserver["smoke-webhooks"].if).toBe(
        expression(
          "!cancelled() && github.event_name == 'push' && github.ref == 'refs/heads/main' && needs.app-deploy-check.result == 'success'",
        ),
      );
    });
  });

  describe("end-to-end tests", () => {
    type Step = {
      uses?: string;
      with?: Record<string, unknown>;
      env?: Record<string, string>;
    };
    const jobs = workflows.find(({ name }) => name === "devserver.yaml")
      ?.workflow.jobs as Record<
      string,
      Job & { needs?: string | string[]; steps?: Step[] }
    >;
    const shardSteps = (id: string) =>
      (jobs[id].steps ?? []).filter(
        (step) => step.uses === "./.github/actions/e2e-shard",
      );
    const runsE2e = (id: string) =>
      shardSteps(id).some((step) => step.with?.e2e !== "false");

    it("never run in the merge queue", () => {
      const inQueue = Object.keys(jobs).filter(
        (id) =>
          !jobs[id].if?.includes("event_name") ||
          jobs[id].if?.includes("merge_group"),
      );
      expect(inQueue).toContain("integration");
      expect(inQueue.filter(runsE2e)).toEqual([]);
    });

    it("keep the integration tests and the image smoke check in the merge queue", () => {
      const [step] = shardSteps("integration");
      const expression = (body: string) => `\${{ ${body} }}`;
      expect(step.with?.integration).toBe(
        expression("needs.changes.outputs.integration"),
      );
      expect(step.with?.smoke).toBe(expression("matrix.shard == 1"));
    });

    it("gate every pull request", () => {
      expect(jobs.e2e.if).toMatch(
        /^\$\{\{ !cancelled\(\) && needs\.changes\.result == 'success' && github\.event_name == 'pull_request' && /,
      );
      expect(runsE2e("e2e")).toBe(true);
    });

    it("start on a pull request only the shards the plan counts, and a failed plan fails the gate", () => {
      const e2e = jobs.e2e as typeof jobs.e2e & {
        strategy: { matrix: { shard: unknown } };
      };
      const expression = (body: string) => `\${{ ${body} }}`;
      const pullRequest =
        "github.event_name == 'pull_request' && (needs.changes.outputs.app_checks == 'true' || needs.changes.outputs.app_image == 'true')";
      expect(jobs["e2e-plan"].if).toBe(
        `${pullRequest} && needs.changes.outputs.narrow == 'true' && needs.changes.outputs.hotfix != 'true'`,
      );
      expect(e2e.if).toBe(
        expression(
          `!cancelled() && needs.changes.result == 'success' && ${pullRequest} && (needs.e2e-plan.result == 'success' || needs.e2e-plan.result == 'skipped')`,
        ),
      );
      expect(e2e.needs).toContain("e2e-plan");
      expect(e2e.strategy.matrix.shard).toBe(
        expression(
          "fromJSON(needs.e2e-plan.outputs.shards || '[1, 2, 3, 4, 5]')",
        ),
      );
      const max = (jobs["e2e-plan"].steps ?? []).find((step) => step.env?.MAX)
        ?.env?.MAX;
      expect(Array.from({ length: Number(max) }, (_, i) => i + 1)).toEqual([
        1, 2, 3, 4, 5,
      ]);
      expect(shardSteps("e2e")[0].with?.total).toBe(
        expression("strategy.job-total"),
      );
      expect(jobs.gate.needs).toEqual(
        expect.arrayContaining(["e2e-plan", "e2e"]),
      );
    });

    it("run in full on every deploy to the devserver and roll it back when they fail", () => {
      const after = jobs["e2e-after-deploy"];
      expect(after.if).toContain(
        "(github.event_name == 'push' || github.event_name == 'workflow_dispatch')",
      );
      expect(after.if).toContain("needs.app-deploy-check.result == 'success'");
      expect(after.needs).toContain("app-deploy-check");
      const [step] = shardSteps("e2e-after-deploy");
      expect(runsE2e("e2e-after-deploy")).toBe(true);
      expect(step.with).not.toHaveProperty("critical");
      expect(step.with).not.toHaveProperty("specs");
      const shifted = "needs.app-shift.outputs.revision != ''";
      expect(jobs["app-deploy"].if).toContain(
        "needs.app-shift.outputs.revision == ''",
      );
      expect(jobs["app-deploy-check"].if).toContain(shifted);
      expect(jobs["app-rollback"].if).toContain(shifted);
      expect(jobs["app-rollback"].needs).toContain("e2e-after-deploy");
      expect(jobs["app-rollback"].if).toContain(
        "needs.e2e-after-deploy.result != 'success'",
      );
    });
  });

  it("runs every planned e2e shard: each matrix lists 1 to the shard total", () => {
    const action = parse(
      readFileSync(
        join(dir, "..", "actions", "e2e-shard", "action.yml"),
        "utf8",
      ),
    ) as { inputs: { total: { default: string } } };
    const sharded = workflows.flatMap(({ name, workflow }) =>
      Object.entries(
        workflow.jobs as Record<
          string,
          {
            strategy?: { matrix?: { shard?: number[] | string } };
            steps?: { uses?: string; with?: Record<string, unknown> }[];
          }
        >,
      ).flatMap(([id, job]) =>
        (job.steps ?? [])
          .filter((step) => step.uses === "./.github/actions/e2e-shard")
          .map((step) => ({
            job: `${name} ${id}`,
            matrix: job.strategy?.matrix?.shard,
            total: Number(step.with?.total ?? action.inputs.total.default),
          })),
      ),
    );
    const planned = sharded.filter(({ matrix }) => typeof matrix === "string");
    expect(planned.map(({ job }) => job)).toEqual(["devserver.yaml e2e"]);
    const fixed = sharded.filter((shard) => !planned.includes(shard));
    expect(fixed.length).toBeGreaterThan(0);
    for (const { job, matrix, total } of fixed) {
      expect(matrix, job).toEqual(
        Array.from({ length: total }, (_, i) => i + 1),
      );
    }
  });

  it("runs mutation testing only weekly or by hand", () => {
    const running = workflows.filter(({ name }) =>
      readFileSync(join(dir, name), "utf8").includes("test:mutation"),
    );
    expect(running.map(({ name }) => name)).toEqual(["mutation.yaml"]);
    expect(triggers(running[0].workflow.on).sort()).toEqual([
      "schedule",
      "workflow_dispatch",
    ]);
    const jobs = running[0].workflow.jobs;
    expect(jobs.plan.if).toBe("github.ref == 'refs/heads/main'");
    expect(jobs.report.if).toContain("needs.plan.result == 'success'");
  });
});
