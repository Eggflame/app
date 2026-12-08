# PR previews

Each pull request from a branch in this repo gets its own URL, `https://pr-<number>---preview-vklgc3kdxa-ew.a.run.app`. The run posts it as a comment on the PR. Pull requests from forks and from Dependabot never get a preview and never get the deploy credentials. `scripts/workflows.test.ts` enforces that rule.

## What a preview connects to

- **Database:** a MongoDB container next to the app, in memory. It starts empty on each cold start and loads a seed that the run builds from the Prisma schema: the indexes and one admin. Data lives until the instance scales to zero.
- **Stripe:** nothing. The keys are fake, so any Stripe call fails. Preview the UI, not payments.
- **Email:** nothing. Without Scaleway keys the app writes mail to the log.
- **Secrets:** none of the devserver or production secrets. The service account `run-app-preview` has no roles. The only secret is the preview admin password, in the `preview` GitHub environment.

Sign in as `admin@preview.eggflame.test` with that password.

## Cost

The `preview` Cloud Run service scales to zero, has at most one instance per revision, and uses request-based billing, so an idle preview costs nothing. Images go to the `preview` image repository, which deletes images after 7 days.

## Cleanup

When a PR closes, `preview-cleanup.yaml` removes the tags and revisions of every closed PR. Run it by hand to sweep again.
