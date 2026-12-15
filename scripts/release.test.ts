import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  deploySource,
  draftArgs,
  type Job,
  MONEY_PATHS_DOC,
  pickBase,
  pickVersion,
  productionChanges,
  type Release,
  refuseUnhealthy,
  refuseUnverified,
  releaseTaskChanges,
  touchesMoney,
} from "./release";

const releases: Release[] = JSON.parse(
  '[{"isDraft":false,"tagName":"v0.1.1"},{"isDraft":false,"tagName":"v0.1.0"},{"isDraft":false,"tagName":"v0.0.19"}]',
);

const run = (conclusion: string, status = "completed") => ({
  databaseId: 1,
  headSha: "abc",
  status,
  conclusion,
});

describe("pickBase", () => {
  it("takes the latest release that deployed", () => {
    expect(pickBase(releases, () => [run("success")])).toBe("v0.1.1");
  });

  it("passes over a release whose deploy failed", () => {
    expect(
      pickBase(releases, (tag) => [
        run(tag === "v0.1.1" ? "failure" : "success"),
      ]),
    ).toBe("v0.1.0");
  });

  it("refuses to guess while the deploy is unfinished or missing", () => {
    expect(() => pickBase(releases, () => [])).toThrow("unknown");
    expect(() => pickBase(releases, () => [run("", "in_progress")])).toThrow(
      "unknown",
    );
  });
});

describe("pickVersion", () => {
  const tags = ["v0.1.1", "v0.1.0", "v0.0.9"];

  it("bumps the last number of the highest version", () => {
    expect(pickVersion({ releases, tags })).toBe("v0.1.2");
  });

  it("takes the version of a hotfix branch", () => {
    expect(pickVersion({ releases, tags, hotfixBranch: "hotfix/v0.1.2" })).toBe(
      "v0.1.2",
    );
  });

  it("never reuses a tag or doubles a draft", () => {
    expect(() => pickVersion({ releases, tags, requested: "v0.1.0" })).toThrow(
      "exists",
    );
    expect(() =>
      pickVersion({
        releases: [...releases, { tagName: "v0.1.2", isDraft: true }],
        tags,
      }),
    ).toThrow("draft");
  });
});

const jobs = (recorded: string): Job[] =>
  recorded.split("\n").map((line) => {
    const [name, conclusion] = line.split("\t");
    return { name, conclusion };
  });

const drillRollback = jobs(`changes\tsuccess
tested-image\tsuccess
app-deploy / deploy\tsuccess
app-deploy-check\tsuccess
e2e-after-deploy (3)\tsuccess
e2e-after-deploy (1)\tfailure
e2e-report\tsuccess
app-rollback\tsuccess`);

const deployed = jobs(`app-deploy / deploy\tsuccess
app-deploy-check\tsuccess
e2e-after-deploy (1)\tsuccess
app-rollback\tskipped`);

const shifted = jobs(`app-shift\tsuccess
app-deploy\tskipped
app-deploy-check\tsuccess
e2e-after-deploy (1)\tsuccess
app-rollback\tskipped`);

const shiftedNothing = jobs(`app-shift\tsuccess
app-deploy\tskipped
app-deploy-check\tskipped
app-rollback\tskipped`);

const docsOnly = jobs(`changes\tsuccess
app-deploy\tskipped
app-deploy-check\tskipped
app-rollback\tskipped`);

const push = (headSha: string, conclusion: string, ran: Job[]) => ({
  databaseId: 7,
  headSha,
  status: "completed",
  conclusion,
  jobs: ran,
});

describe("refuseUnhealthy", () => {
  const rollback = push("bad", "failure", drillRollback);

  it("refuses a rolled back commit", () => {
    expect(() => refuseUnhealthy(["bad"], [rollback])).toThrow("rolled back");
  });

  it("refuses a later commit that did not deploy", () => {
    expect(() =>
      refuseUnhealthy(
        ["docs", "bad"],
        [push("docs", "success", docsOnly), rollback],
      ),
    ).toThrow("rolled back bad");
  });

  it("allows a later commit once a deploy passed", () => {
    expect(() =>
      refuseUnhealthy(
        ["fix", "bad"],
        [push("fix", "success", deployed), rollback],
      ),
    ).not.toThrow();
  });

  it("allows a later commit once a queued revision shifted and passed", () => {
    expect(() =>
      refuseUnhealthy(
        ["fix", "bad"],
        [push("fix", "success", shifted), rollback],
      ),
    ).not.toThrow();
  });

  it("refuses a later commit whose shift deployed nothing", () => {
    expect(() =>
      refuseUnhealthy(
        ["fix", "bad"],
        [push("fix", "success", shiftedNothing), rollback],
      ),
    ).toThrow("rolled back bad");
  });

  it("refuses a failed run and an unfinished one", () => {
    const failed = jobs("redirect-deploy / deploy\tfailure");
    expect(() =>
      refuseUnhealthy(["a"], [push("a", "failure", failed)]),
    ).toThrow("failed");
    expect(() =>
      refuseUnhealthy(["a"], [{ ...push("a", "", []), status: "in_progress" }]),
    ).toThrow("still running");
  });

  it("waits for an older run that can still roll back", () => {
    expect(() =>
      refuseUnhealthy(
        ["new", "old"],
        [
          push("new", "success", deployed),
          { ...push("old", "", []), status: "in_progress" },
        ],
      ),
    ).toThrow("still running");
  });

  it("refuses a commit that has no devserver run", () => {
    expect(() =>
      refuseUnhealthy(["new", "old"], [push("old", "success", deployed)]),
    ).toThrow("no devserver run");
  });

  it("allows a run that a newer merge cancelled", () => {
    expect(() =>
      refuseUnhealthy(["a"], [push("a", "cancelled", [])]),
    ).not.toThrow();
  });
});

describe("refuseUnverified", () => {
  const cancelled = jobs(`changes\tsuccess
tested-image\tskipped
app-deploy\tskipped
app-deploy-check\tskipped
e2e-after-deploy\tskipped
app-rollback\tskipped`);
  const appChange = (_from: string, _to: string) => true;
  const noAppChange = (_from: string, _to: string) => false;
  const check = (
    commits: string[],
    pushRuns: ReturnType<typeof push>[],
    appChanged = appChange,
    laterVerified: () => string | undefined = () => "later",
  ) =>
    refuseUnverified({
      commits,
      base: "base",
      pushRuns,
      appChanged,
      laterVerified,
    });

  it("refuses a commit whose only run was cancelled and names the later one", () => {
    expect(() => check(["a"], [push("a", "cancelled", cancelled)])).toThrow(
      "Release later instead",
    );
  });

  it("refuses a commit that was cancelled before it ran any job", () => {
    expect(() => check(["a"], [push("a", "cancelled", [])])).toThrow(
      "never passed",
    );
  });

  it("says so when no later commit has passed yet", () => {
    expect(() =>
      check(["a"], [push("a", "cancelled", [])], appChange, () => undefined),
    ).toThrow("No later commit has passed");
  });

  it("refuses a commit with no run at all when the app changed", () => {
    expect(() => check(["a"], [])).toThrow("none");
  });

  it("allows a commit whose push run passed the e2e suite", () => {
    expect(() => check(["a"], [push("a", "success", deployed)])).not.toThrow();
  });

  it("refuses a successful run whose e2e suite did not run", () => {
    const skipped = jobs(`app-deploy / deploy\tsuccess
app-deploy-check\tsuccess
e2e-after-deploy (1)\tskipped`);
    expect(() => check(["a"], [push("a", "success", skipped)])).toThrow(
      "never passed",
    );
  });

  it("allows a commit that changes nothing the deploy uses", () => {
    expect(() =>
      check(["a"], [push("a", "cancelled", cancelled)], noAppChange),
    ).not.toThrow();
  });

  it("measures the change from the nearest commit that passed", () => {
    const seen: string[] = [];
    check(["b", "a"], [push("a", "success", deployed)], (from, to) => {
      seen.push(`${from}..${to}`);
      return false;
    });
    expect(seen).toEqual(["a..b"]);
  });

  it("measures from the base when no commit passed", () => {
    const seen: string[] = [];
    check(["b", "a"], [], (from, to) => {
      seen.push(`${from}..${to}`);
      return false;
    });
    expect(seen).toEqual(["base..b"]);
  });

  it("never counts a rolled back run as a pass", () => {
    expect(() =>
      check(["a"], [push("a", "success", [...deployed, ...drillRollback])]),
    ).toThrow("never passed");
  });

  it("accepts a legacy run that deployed before the e2e job existed", () => {
    const legacy = jobs(`app-deploy / deploy\tsuccess
app-deploy-check\tsuccess`);
    expect(() => check(["a"], [push("a", "success", legacy)])).not.toThrow();
  });
});

describe("productionChanges", () => {
  it("lists variables, scripts, events and settings since the base", () => {
    expect(
      productionChanges({
        envExampleDiff: `--- a/env.example
+++ b/env.example
@@ -1,2 +1,4 @@
 NODE_ENV=development
+# NEW_OPTIONAL=1
+NEW_SECRET=xxx
+# Origin of the links.`,
        sourceDiff: `+++ b/src/lib/a.ts
+const a = process.env.NEW_READ;
+const b = process.env["BRACKET_READ"];
+const c = process.env.DATABASE_URL;
-const d = process.env.REMOVED_READ;`,
        baseReads: "v0.1.1:src/lib/b.ts:process.env.DATABASE_URL",
        scripts:
          "A\tsrc/scripts/backfill-x.ts\nM\tsrc/scripts/helper.ts\nA\tsrc/scripts/helper.test.ts",
        packageJson: JSON.stringify({
          scripts: { "script:backfill-x": "tsx src/scripts/backfill-x.ts" },
        }),
        baseEvents: '["invoice.paid", "invoice.sent"]',
        events: '["invoice.paid", "v2.core.account[identity].updated"]',
        files: [
          ".github/workflows/production.yaml",
          "services/redirect/Dockerfile",
          "src/lib/a.ts",
        ],
      }),
    ).toEqual({
      env: ["BRACKET_READ", "NEW_OPTIONAL", "NEW_READ", "NEW_SECRET"],
      scripts: ["new pnpm script:backfill-x", "changed src/scripts/helper.ts"],
      addedEvents: ["v2.core.account[identity].updated"],
      removedEvents: ["invoice.sent"],
      infrastructure: [
        ".github/workflows/production.yaml",
        "services/redirect/Dockerfile",
      ],
    });
  });
});

describe("draftArgs", () => {
  it("only ever creates a draft of the checked commit", () => {
    const args = draftArgs({ version: "v0.1.2", sha: "abc", base: "v0.1.1" });
    expect(args.slice(0, 6)).toEqual([
      "release",
      "create",
      "v0.1.2",
      "--draft",
      "--target",
      "abc",
    ]);
  });

  it("says in the notes that a hotfix is not from main", () => {
    const args = draftArgs({
      version: "v0.1.2",
      sha: "abc",
      base: "v0.1.1",
      hotfixBranch: "hotfix/v0.1.2",
    });
    expect(args).toContain("--draft");
    expect(args.at(-1)).toContain("on top of v0.1.1");
  });
});

describe("deploySource", () => {
  it("tells a promoted image from a build", () => {
    const job = (conclusion: string) => ({
      name: "app-deploy / deploy",
      conclusion: "success",
      steps: [{ name: "Build and Push Container", conclusion }],
    });
    expect(deploySource(job("skipped"))).toBe("promoted the devserver image");
    expect(deploySource(job("success"))).toContain("image was missing");
  });
});

describe("releaseTaskChanges", () => {
  it("lists new tasks as automatic and a changed or removed task as a stop", () => {
    expect(
      releaseTaskChanges(
        [
          "A\tsrc/release-tasks/0003-backfill.ts",
          "M\tsrc/release-tasks/0001-payout-line-item-index.ts",
          "D\tsrc/release-tasks/0002-payout-transfer-index.ts",
          "M\tsrc/release-tasks/index.ts",
          "A\tsrc/release-tasks/index.test.ts",
        ].join("\n"),
      ),
    ).toEqual([
      "0003-backfill: release-tasks runs it after the approval",
      "0001-payout-line-item-index: changed or removed, so release-tasks stops if it finished on production. Restore the file.",
      "0002-payout-transfer-index: changed or removed, so release-tasks stops if it finished on production. Restore the file.",
    ]);
  });
});

describe("touchesMoney", () => {
  it("A release that changes a money path waits for an approval.", () => {
    for (const file of [
      "src/features/payouts/db.ts",
      "src/features/invoices/components/form.tsx",
      "src/features/self-billed-invoices/actions/retry.ts",
      "src/features/money-reconciler/run.ts",
      "src/features/creators/stripe.ts",
      "src/features/brands/webhooks.ts",
      "src/app/api/stripe/webhook/route.ts",
      "src/lib/money.ts",
      "src/lib/stripe-idempotency.ts",
      "src/config/stripe-api-version.ts",
      "src/lib/stripe-webhook.ts",
      "src/config/money.ts",
      "src/api/routes/payouts.ts",
      "src/features/campaigns/invoice-totals.ts",
    ]) {
      expect(touchesMoney(["README.md", file]), file).toBe(true);
    }
  });

  it("A release that changes its own gate waits for an approval, so it cannot weaken the gate it runs under.", () => {
    for (const file of [
      ".github/workflows/production.yaml",
      ".github/workflows/release-job.yaml",
      ".github/workflows/deploy-cloud-run.yaml",
      ".github/scripts/release-plan.sh",
      ".github/actions/setup-pnpm/action.yml",
      "scripts/release.ts",
      "scripts/release-scope.ts",
      "scripts/refuse-unverified-release.ts",
      "src/scripts/release-job.ts",
      "src/release-tasks/0003-new.ts",
      "release-job.Dockerfile",
    ]) {
      expect(touchesMoney([file]), file).toBe(true);
    }
  });

  it("A release that changes no money path needs no approval for its code.", () => {
    expect(
      touchesMoney([
        "src/features/campaigns/db.ts",
        "src/config/stripe-webhook-events.ts",
        "src/lib/moneyish.ts",
        ".github/workflows/devserver.yaml",
        "scripts/workflows.test.ts",
        "docs/domain/billing.md",
      ]),
    ).toBe(false);
  });

  it("lists the money paths of AGENTS.md, so the two cannot drift", () => {
    const agents = readFileSync(
      join(import.meta.dirname, "..", "AGENTS.md"),
      "utf8",
    );
    expect(
      agents,
      "AGENTS.md names the money paths. Change MONEY_PATHS_DOC and MONEY_PATHS in scripts/release.ts with it.",
    ).toContain(`- Money paths: ${MONEY_PATHS_DOC}.`);
  });
});
