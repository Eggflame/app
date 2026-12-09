# PR previews

A pull request from a branch in this repo gets a preview when it has the `preview` label. Adding the label deploys the image that CI built for the PR's latest commit. When CI is still running, the deploy waits for it, and it fails when CI fails or built no app image. While the label stays, each push deploys again. Removing the label does not remove the preview; closing the PR does. Each preview has its own URL, `https://pr-<number>---preview-vklgc3kdxa-ew.a.run.app`. The run posts it as a comment on the PR. Pull requests from forks and from Dependabot never get a preview and never get the deploy credentials. `scripts/workflows.test.ts` enforces that rule.

## What a preview connects to

- **Database:** a MongoDB container next to the app, in memory. It starts empty on each cold start and loads a seed that the run builds from the Prisma schema: the indexes and one admin. Data lives until the instance scales to zero.
- **Stripe:** nothing. The keys are fake, so any Stripe call fails. Preview the UI, not payments.
- **Email:** nothing. Without Scaleway keys the app writes mail to the log.
- **Secrets:** none of the devserver or production secrets. The service account `run-app-preview` has no roles. The only secret is the preview admin password, in the `preview` GitHub environment.

Sign in as `admin@preview.eggflame.test` with that password. A preview keeps the password it was deployed with, so after a change to the secret, rerun the `preview / deploy` job. The password must pass the login form rules. When it does not, the seed step fails and names the rule. Every preview is public and shares that one password, so a preview holds only seed data, never real data.

The seed is an environment variable of the revision, so anyone who can read the service in GCP sees the admin password hash.

## Cost

The `preview` Cloud Run service scales to zero, has at most one instance per revision, and uses request-based billing, so an idle preview costs nothing. Images go to the `preview` image repository, which deletes images after 7 days.

## Cleanup

When a PR closes, and once a day, `preview-cleanup.yaml` removes the tags and revisions of every closed PR. A failed deploy deletes its own revision.

## One-time setup

The `preview` service, the `preview` image repository with its 7-day cleanup policy, the service accounts `deploy-preview` (deploys through Workload Identity Federation, only from the `preview` GitHub environment) and `run-app-preview` (no roles), and the `preview` GitHub environment with the variable `DEPLOY_SERVICE_ACCOUNT` and the secret `PREVIEW_ADMIN_PASSWORD` exist already. Change them only with the maintainer.
