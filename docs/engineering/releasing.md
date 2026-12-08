# Releasing

Publishing a GitHub release deploys production through the workflow `.github/workflows/production.yaml`.

Each deploy job runs in a GitHub environment and authenticates to Google Cloud only as that environment's service account (`DEPLOY_SERVICE_ACCOUNT`): `deploy-prod` for `production` and `redirect`, `deploy-dev` for the devservers, `deploy-preview` for previews. The repository's Workload Identity principal set holds no project role, so a workflow without an environment cannot read a secret or change a service. Never grant a role to the principal set; grant it to the environment's service account on the one resource it needs. A tag older than v0.1.0 still authenticates without a service account, so redeploy it with `scripts/deploy-production.sh`.

Production runs the image that the devserver ran. A merge to `main` deploys one image per commit to the devserver: the image its pull request built and tested, when the merge commit has the same tree, or else a fresh build. A release copies the image of the released commit to production, with the same digest, and does not build again. The image holds no environment values: Cloud Run sets them at run time, so never add a build argument or an env file that differs per environment.

A release builds from source only when no image exists for its commit. That happens when the commit changed only files that the devserver workflow ignores, or when a newer merge replaced its devserver deploy while it waited in the queue. The redirect service has an image only for commits that changed `services/redirect/`, so most releases build it.

Before you publish, run `pnpm script:check-references` against the production database and fix every broken reference it reports. Also run `pnpm script:check-webhook-events` with the production Stripe key and enable every event it reports.

Every database needs the partial unique index on `payout.lineItemId` (see [`../domain/campaigns.md`](../domain/campaigns.md)). `pnpm script:find-duplicate-payouts` lists line items with more than one payout and exits 1 while any exist; an admin resolves those by hand. Then `pnpm script:create-payout-line-item-index` creates the index. Both are safe to run again.

Every database also needs the partial unique index on `payout.stripeTransferId`, so one Stripe transfer belongs to one payout. Run `pnpm script:find-duplicate-payout-transfers` first. It lists transfers held by more than one payout and exits 1 while any exist; an admin resolves those by hand. Then run `pnpm script:create-payout-transfer-index`, which refuses to run while duplicates exist. Both are safe to run again.

## Hotfixes

A fix for `main` that cannot wait goes on a branch named `hotfix/<topic>`. Its pull request runs only the critical e2e specs, so it can merge in a few minutes. The merge deploys to the devserver as usual, then runs the full e2e suite against the same image. If that suite fails, or the devserver health check fails, the workflow sends all devserver traffic back to the revision that served before and the run fails. Never release a commit whose devserver run rolled back: its image still exists and a release would copy it to production. The next merge to `main` routes the devserver back to its newest revision, and runs the full suite again because a hotfix merged since the last passing run. A lookup that fails also runs the full suite. While the full suite runs, later merges wait to deploy. To retry a failed run, re-run all jobs: re-running only the failed jobs can turn the run green and leave the old revision serving.

Any branch named `hotfix/` takes the lane. That is a trust choice: the full suite after the merge still catches what the critical specs miss.

To prove the rollback without broken code on `main`, run "Eggflame - Devserver" by hand on `main` with a `drill`: `unhealthy` fails the health check, `e2e-failure` runs the full e2e suite and fails it. The run redeploys `main` as a new revision and must end with `app-rollback` sending traffic back to the revision that served before. After a merge that changes neither the image nor the deploy, such as docs, the drill takes the tested image of the last commit that did.

A fix that must reach production before what is on `main` is a hotfix release from a `hotfix/vX.Y.Z` branch cut from the last tag (see the `release` skill). Its twin pull request into `main` takes the hotfix lane.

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
