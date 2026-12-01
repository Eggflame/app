# Releasing

Publishing a GitHub release deploys production through the workflow `.github/workflows/app-production.yaml`.

Production runs the image that the devserver ran. A merge to `main` builds one image per commit and deploys it to the devserver. A release copies the image of the released commit to production, with the same digest, and does not build again. The image holds no environment values: Cloud Run sets them at run time, so never add a build argument or an env file that differs per environment.

A release builds from source only when no image exists for its commit. That happens when the commit changed only files that the devserver workflow ignores, or when a newer merge cancelled its devserver build. The redirect service has an image only for commits that changed `services/redirect/`, so most releases build it.

Before you publish, run `pnpm script:check-references` against the production database and fix every broken reference it reports.

Every database needs the partial unique index on `payout.lineItemId` (see [`../domain/campaigns.md`](../domain/campaigns.md)). `pnpm script:find-duplicate-payouts` lists line items with more than one payout and exits 1 while any exist; an admin resolves those by hand. Then `pnpm script:create-payout-line-item-index` creates the index. Both are safe to run again.
