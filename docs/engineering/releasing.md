# Releasing

Publishing a GitHub release deploys production through the workflow `.github/workflows/production.yaml`.

Each deploy job runs in a GitHub environment and authenticates to Google Cloud only as that environment's service account (`DEPLOY_SERVICE_ACCOUNT`): `deploy-prod` for `production` and `redirect`, `deploy-dev` for the devservers, `deploy-preview` for previews. The repository's Workload Identity principal set holds no project role, so a workflow without an environment cannot read a secret or change a service. Never grant a role to the principal set; grant it to the environment's service account on the one resource it needs. A tag older than v0.1.0 still authenticates without a service account, so redeploy it with `scripts/deploy-production.sh`.

Production runs the image that the devserver ran. A merge to `main` deploys one image per commit to the devserver: the image its merge queue run built and tested, or else its pull request run, when the merge commit has the same tree; otherwise a fresh build. Its merge queue run also deploys that image as a devserver revision without traffic (`queue-revision`), and the merge sends all traffic to that revision (`app-shift`) when it is ready, so most merges make no new revision. Otherwise the merge deploys as before. After either path, the devserver check fails unless every revision that gets traffic carries the merged commit's `commit-sha` label. The queue revision boots code whose tests still run, with the devserver secrets: the devserver environment admits `gh-readonly-queue/main/*` for that, and GitHub applies no ruleset to those branches, so anyone with write access who pushes such a branch gets the `deploy-dev` account. That reaches production: the account can overwrite `devserver:<sha>` of a merged commit before its release copies that tag. Give write access only to people who could already change the environment. A release copies the image of the released commit to production, with the same digest, and does not build again. The image holds no environment values: Cloud Run sets them at run time, so never add a build argument or an env file that differs per environment.

A release builds from source only when no image exists for its commit. That happens when the commit changed only files that the devserver workflow ignores, or when a newer merge replaced its devserver deploy while it waited in the queue. The redirect service has an image only for commits that changed `services/redirect/`, so most releases build it.

Every database needs the partial unique indexes on `payout.lineItemId` and `payout.stripeTransferId` (see [`../domain/campaigns.md`](../domain/campaigns.md)). On production and the devserver the release tasks `0001-payout-line-item-index` and `0002-payout-transfer-index` create them (see [Release tasks](#release-tasks)). Tests, the sandbox and previews run the same tasks with `pnpm script:create-payout-line-item-index` and `pnpm script:create-payout-transfer-index`.

## Release gates

Before either production deploy starts, and before the release tasks, the job `release-gates` runs the read-only checks in `src/scripts/release-gates.ts`: broken references, duplicate payouts and duplicate payout transfers. When one finds a problem, nothing deploys and the previous revision keeps serving. Fix the data, then re-run all jobs of the production run. Each merge to `main` runs the same job against the devserver database, so a change to the job runs there before a release.

The job runs as a Cloud Run Job (`.github/workflows/release-job.yaml`), built from `release-job.Dockerfile` once per commit. The first phase of a commit builds the image `release-job:<sha>` before any credentials exist and pushes it. Every later phase of that commit, in either environment, finds that tag and runs its digest without a build. A release of a commit on `main` so runs the image that the devserver rehearsal built and ran. Like `devserver:<sha>`, every deploy account may overwrite the tag before a release reads it. It connects with a database user that has only the `read` role, and it fails before any check when that user may do more than read. The GitHub run is public, so it shows only the result and a link: the documents each check found are in the job's log in Cloud Logging.

## Webhook sync

After the gates, the job `release-sync` runs the phase `sync-webhooks` (`src/scripts/webhook-sync.ts`). It adds every event in `src/config/stripe-webhook-events.ts` to each enabled webhook endpoint or event destination whose path is a webhook route's path, and both deploys wait for it. It only adds events, never removes one, and never creates, deletes or otherwise changes an endpoint, so running it again changes nothing. When a route has no enabled endpoint, or an endpoint does not listen to the account's own events, it fails before any write and names the route: fix that in the Stripe dashboard, then re-run all jobs. An event the code no longer handles stays on the endpoint: the release report lists it, and you remove it by hand after the deploy. `pnpm script:check-webhook-events` shows what the sync would add, without writing.

The job refuses a key that does not fit its `STRIPE_KEY_MODE`: production takes only a live restricted key (`rk_live_`) with write access to webhook endpoints and event destinations, read access to events, and nothing else; the devserver takes only a test-mode key. Each merge to `main` runs the sync against the devserver's sandbox account.

The sync runs after the approval and before the deploy. That is safe because it only adds events: both webhook routes answer 200 to an event they do not handle, so the revision that still serves acknowledges a new event and does not process it until the deploy. Before this job, Stripe did not send that event at all.

## Release tasks

A one-off data change, such as an index or a backfill, is a release task: a numbered file in `src/release-tasks/`, listed in `src/release-tasks/index.ts`. It names the collections it writes and its kind of change, has a `plan` that counts what it will change and writes nothing, and a `run` that changes only that and returns the real count. Both count from the current data, so a task whose work is already done plans 0. A task only adds: it never drops a collection or an index and never unsets a field, so the revision that still serves can read the data ("expand, then contract"). When the data needs a person, such as two payouts that hold one transfer, the task throws `NeedsPerson`: the job stops, and its log names the task and what to fix.

The ledger, the collection `release_task`, holds one document per finished task, with the SHA-256 of its file and the finish time. A finished task never runs again. Never edit or delete the file of a finished task: the next job stops before any write. Put a change in a new task.

A release runs them in this order, and nothing deploys when a job fails:

1. `release-gates`: the read-only checks above.
2. `release-plan`, at the same time as the gates and as `refuse-rolled-back` and `refuse-unverified` (phase `tasks-plan`, read-only user, environment `release-check`): stops on a finished task whose file changed or is gone, then dry-runs every pending task. It logs each task's count and the plan's digest to Cloud Logging. The job summary shows only the task ids and their kinds of change, because the GitHub log is public.
3. `release-approval-check` fails when the environment `release-approval` has no required reviewers. Then `release-approve` waits in `release-approval` until steps 1 to 3 and the refuse checks pass: this is the one approval of a release. Read the plan in the log of `release-plan` first.
4. `release-sync` and `release-tasks` (phase `tasks-run`, environment `release-tasks`, its own database user). `release-tasks` reads the approved plan's digest from the log of `release-plan` and passes it to the job, never through GitHub. The job dry-runs again and writes nothing unless the digest is the same. Then it runs each pending task in order, adds it to the ledger, and stops at the first task that fails or changes another count than it planned; later tasks do not run.
5. `app-deploy` and `redirect-deploy`.

When `release-tasks` stops on a changed plan, the data changed while the approval waited: re-run all jobs and approve the new plan. "Re-run failed jobs" keeps the old plan and stops again. When a task's count differed, check the data in its log before the next release.

Each merge to `main` runs the same jobs against the devserver database, without the approval: `release-plan` after the gates, then `release-sync` and `release-tasks`. The devserver deploy does not wait for them.

The task user's privileges are pinned in `src/scripts/task-privileges.ts`: before any write, `release-tasks` fails when its user may do more than read the app database, create indexes in it, insert into `release_task`, and `update` the collections whose tasks change documents. Creating an index changes no document, so the role allows it on every collection: a new index task needs no change in Atlas. Give the user the built-in `read` role on the app database and a custom role `release-tasks-<env>` with exactly these actions on the app database:

| Collection | Actions |
| --- | --- |
| all collections | `createIndex` |
| `release_task` | `insert` |

A new task that changes documents in a collection needs that role widened with `update` on that collection before the release: `pnpm test` fails until `src/scripts/task-privileges.test.ts` lists the new actions.

## Environments and accounts

The release jobs' environments and accounts live outside the repo:

| | Production | Devserver |
| --- | --- | --- |
| Gates: GitHub environment, deploy account | `release-check` (tags `v*`), `deploy-release-prod` | `release-check-dev` (`main`), `deploy-release-dev` |
| Gates: Cloud Run Job | `release-gates` | `release-gates-dev` |
| Gates: runs as | `run-release-prod` | `run-release-dev` |
| Gates: database URL secret | `PROD_MONGODB_RELEASE_READONLY_URI` | `DEV_MONGODB_RELEASE_READONLY_URI` |
| Sync: GitHub environment, deploy account | `release-sync` (tags `v*`), `deploy-release-sync-prod` | `release-sync-dev` (`main`), `deploy-release-sync-dev` |
| Sync: Cloud Run Job | `release-sync` | `release-sync-dev` |
| Sync: runs as | `run-release-sync-prod` | `run-release-sync-dev` |
| Sync: Stripe key secret | `PROD_STRIPE_WEBHOOK_SYNC_KEY` (live, restricted) | `SANDBOX_STRIPE_WEBHOOK_SYNC_KEY` (test mode) |
| Plan: GitHub environment, deploy account | `release-check`, `deploy-release-prod` | `release-check-dev`, `deploy-release-dev` |
| Plan: Cloud Run Job | `release-plan` | `release-plan-dev` |
| Plan: runs as, database URL secret | `run-release-prod`, `PROD_MONGODB_RELEASE_READONLY_URI` | `run-release-dev`, `DEV_MONGODB_RELEASE_READONLY_URI` |
| Approval: GitHub environment | `release-approval` (tags `v*`, required reviewers) | none |
| Tasks: GitHub environment, deploy account | `release-tasks` (tags `v*`), `deploy-release-tasks-prod` | `release-tasks-dev` (`main`), `deploy-release-tasks-dev` |
| Tasks: Cloud Run Job | `release-tasks` | `release-tasks-dev` |
| Tasks: runs as | `run-release-tasks-prod` | `run-release-tasks-dev` |
| Tasks: database URL secret | `PROD_MONGODB_RELEASE_TASKS_URI` | `DEV_MONGODB_RELEASE_TASKS_URI` |
| Smoke: GitHub environment, deploy account, runs as, Stripe key secret | none | those of Sync |
| Smoke: Cloud Run Job | none | `release-smoke-dev` |

Each deploy account may push to and read the `app` repository, deploy and run its job, and act as its runtime account. On the devserver the sync deploy account deploys and runs two jobs: the sync and the smoke check. Each runtime account may read only its own secret. The plan and tasks deploy accounts also read log entries (`roles/logging.viewer` on the project): the plan's account for the job summary, the tasks account for the plan's digest. The tasks deploy account runs its job with an environment override (`roles/run.jobsExecutorWithOverrides` on the job `release-tasks` or `release-tasks-dev`).

## Prepare a release

`pnpm release:prepare` checks the commit, picks the version, lists what production must change first and creates a draft release. `--dry-run` creates nothing, and `--check` checks the production deploy after publishing. Only the maintainer publishes, and only the maintainer changes production.

The script bumps the last number of the version. Pass `--version` for a minor or major step only when the maintainer says so, and leave `version` in `package.json` alone.

The report cannot see settings outside the repo. Read the diff for new Stripe features that need a live dashboard setting, and for new service accounts, roles, Cloud Run settings, GitHub environments or required reviewers.

Never move or reuse a published tag: production may already run it. Fix the cause in a pull request and prepare the next version. A failed deploy leaves the previous version running.

## Judge the risk

Judge the tree diff from the base of the report (`git diff <tag> <sha>`), not the commit list: after a hotfix the list holds twins. Read the diff by area. For a large diff, give each area to a worker with `git diff <tag> <sha> -- <paths>` and the questions, and have it report findings with file and PR.

| Area | Paths | Ask |
| --- | --- | --- |
| Money | `src/features/{payouts,invoices,self-billed-invoices,money-reconciler}/`, every `stripe.ts` and `webhooks.ts`, `src/app/api/stripe/`, `src/lib/money.ts`, `src/lib/stripe-idempotency.ts`, `src/config/stripe-api-version.ts` | Can a retry, a webhook or a changed idempotency key move money twice or not at all? Do records made by the old code still pass the new rules? |
| Data | `prisma/schema.prisma`, `src/scripts/` | Do documents written by the old code still read? Does the old revision still work after the new scripts ran? |
| Deploy path | `.github/workflows/*production*`, `.github/workflows/deploy-cloud-run.yaml`, `Dockerfile`, `services/redirect/Dockerfile`, `next.config.ts` | The devserver does not test the production jobs: the release is their first run. |
| Access | `src/features/auth/`, `src/lib/auth.ts`, `src/lib/auth-helpers.ts`, `src/lib/organization-roles.ts`, `src/api/`, `src/lib/safe-action.ts`, `src/proxy.ts` | Can someone get in who could not before, or is a user locked out? |
| Redirect | `services/redirect/` | Do live short links still resolve? |

Then give a verdict:

- **Low:** UI, copy and docs only, or a small fix with tests.
- **Medium:** behavior changes in one money or access path, or a
  schema change the old revision can read.
- **High:** any of: a change outside the repo before publishing, a schema
  change the old revision cannot read, a first run of a changed
  production job, many money paths at once, or weeks of work in one
  release. Suggest how to cut the risk: release a smaller commit first,
  or run the scripts and the outside changes a day early.

For each point, name the PR, why it is risky, what to watch after the
deploy (log query, page, Stripe dashboard), and if a rollback to the
previous revision is safe. A rollback is not safe once the new code has
written data the old code cannot read, or has moved money.

## Smoke checks

After the deploys, the job `smoke` in `production.yaml` sends GET requests to production. It has no credentials.

| Check | Passes when |
| --- | --- |
| `https://app.eggflame.com/login` | HTTP 200 |
| `scripts/check-health.sh https://app.eggflame.com` | the app answers after it pings its database |
| `https://go.eggflame.com/smoke-check-no-such-link` | HTTP 404 `Not found`, which the redirect service answers only after it looked the slug up in the database |

A real short link is not checked, because each visit counts a click in the production database.

### Webhook deliveries

Only the devserver checks webhook deliveries. A release does not, because production gets too few Stripe events for a 10-minute wait to prove anything. After a merge to `main` deploys the devserver, the job `smoke-webhooks` in `devserver.yaml` runs the release-job phase `smoke-webhooks` (`src/scripts/webhook-delivery.ts`). It waits 10 minutes, then reads the sandbox account's own events from the first 5 of them. It fails when one still has a pending webhook delivery (`pending_webhooks` above 0): Stripe still retries it, or gave up. Events from before the job started went to the revision that served before, so they do not count. Read the job's log in Cloud Logging first: it names each event, and a pending delivery can come from an endpoint that is not the app's.

The check has limits:

- It sees only v1 events of the account itself. The Connect route gets thin events from connected accounts, and Stripe shows no delivery status for those: look at the Connect event destination in the Stripe dashboard after a release that changes payments.
- When no event arrives in the 5 minutes, it passes and logs that it proved nothing. A key that may only read events cannot create one.

It runs with the webhook sync's environment, accounts and key, which may read events and manage webhook endpoints, and nothing else: a new Stripe check adds a permission to that key instead of a new key. The job refuses a key that does not fit its `STRIPE_KEY_MODE`, and fails before the wait unless Stripe refuses the key to read the balance and transfers.

A failed check turns the run red. The job summary names the service and prints the command that sends its traffic back to the revision that served before. Nothing rolls back on its own. A rollback is not safe once the new revision wrote data that the old code cannot read, or moved money: fix forward with a [hotfix](#hotfixes) instead. To check again without a deploy, re-run only the failed jobs.

The checks test the URL, not a revision. While traffic is pinned by an earlier rollback, a release gets no traffic and the checks test the old revision. Run the `--to-latest` command first.

## End-to-end tests after the deploy

The merge queue runs no Playwright tests. Every merge that deploys the app to the devserver then runs the full e2e suite (`e2e-after-deploy`) against the same image. If that suite fails, or the devserver health check fails, the workflow sends all devserver traffic back to the revision that served before and the run fails. The image of a rolled back commit still exists, so `production.yaml` refuses that commit (`.github/scripts/refuse-rolled-back.sh`) when any attempt of its devserver run rolled back. No later run lifts the block: release a later commit. That holds for a flaky test too, since a test that passes only on its retry still fails the run: fix the flake, and release a later commit. A drill runs through `workflow_dispatch` and rolls back on purpose, so it never counts. The next merge to `main` routes the devserver back to its newest revision. While the full suite runs, later merges wait to deploy. To retry a failed run, re-run all jobs: re-running only the failed jobs can turn the run green and leave the old revision serving.

A push run that a newer merge cancelled while it waited never deploys and never runs the suite. `pnpm release:prepare` refuses such a commit: it looks for the nearest commit from the target back to the base whose push run passed `e2e-after-deploy`, or the base itself, and refuses when the deploy inputs changed since then. It uses `.github/scripts/changed-paths.sh` (its `app_deploy` output) for that, the same list that decides whether the devserver deploys, so a commit that changes only docs or tests still releases. The refusal names the nearest later commit that passed. Drill runs are `workflow_dispatch` runs: the check reads only `push` runs, so a drill neither counts as a pass nor hides a cancelled run. `production.yaml` runs the same check in the job `refuse-unverified` (`scripts/refuse-unverified-release.ts`, built on `scripts/release-gate.ts`, the code `pnpm release:prepare` uses), before either deploy job gets credentials. It takes the base the same way (the newest published release with a passed production run, not counting the tag being deployed) and fails closed on any API error. A tag on a commit that is not on `main` is a hotfix release: the check skips it, as `pnpm release:prepare` does.

## Hotfixes

A fix for `main` that cannot wait goes on a branch named `hotfix/<topic>`. Its pull request runs only the critical e2e specs, so it can merge in a few minutes. Then it goes through the merge queue and the full suite after the deploy like any other merge.

Any branch named `hotfix/` takes the lane. That is a trust choice: the full suite after the merge still catches what the critical specs miss.

To prove the rollback without broken code on `main`, run "Eggflame - Devserver" by hand on `main` with a `drill`: `unhealthy` fails the health check, `e2e-failure` runs the full e2e suite and fails it. The run redeploys `main` as a new revision and must end with `app-rollback` sending traffic back to the revision that served before. After a merge that changes neither the image nor the deploy, such as docs, the drill takes the tested image of the last commit that did.

A fix that must reach production before what is on `main` is a hotfix release from a `hotfix/vX.Y.Z` branch cut from the last tag, only when the maintainer asks for one. Push the branch with the fix and its test, then prepare the release with `--target hotfix/vX.Y.Z`. It has no devserver image, so the release builds from source. Open a twin pull request with the same fix into `main` from a `hotfix/<topic>` branch, which takes the hotfix lane.

## When a release does not deploy

Both fallbacks deploy only a release tag, never a branch. Only a person runs them.

**The release event did not start a deploy, but GitHub Actions works.** Start the workflow by hand: in GitHub Actions, open "Eggflame - Production", choose Run workflow, and pick the release tag under "Use workflow from". The run deploys that tag's commit, the same way a published release does. A run from a branch fails in its first job, before the deploy job starts, so it cannot cancel a running deploy. GitHub runs the workflow file from the chosen tag, so this works only for tags cut after the manual trigger was added.

**GitHub Actions is down.** Deploy from your own machine with `gcloud` and Docker:

```sh
scripts/deploy-production.sh app v0.0.20
scripts/deploy-production.sh redirect v0.0.20
```

The script refuses anything that is not a tag. It builds a fresh `linux/amd64` image from a clean copy of the tag's commit (for the app, it first builds the standalone output in a `linux/amd64` Node container), so uncommitted files never reach production, and it works for a hotfix tag on a branch cut from the previous release. It always passes the `eggflame` project and the `europe-west1` region, so your default gcloud project does not matter. It prints the commit, the image, the current revision and the rollback command, and deploys only after you type the tag again. It changes only the image: the service keeps its environment variables and secrets. It then sends all traffic to the new revision, also when an earlier rollback pinned traffic to an old one.

The rollback command pins traffic to the previous revision. While traffic is pinned, a deploy through GitHub Actions creates a revision that gets no traffic, so run `gcloud run services update-traffic <service> --to-latest` once the fix is out.

The script builds without the devserver image, so production runs a different digest than the devserver. A later release through GitHub Actions restores the normal path.
