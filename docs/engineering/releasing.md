# Releasing

Publishing a GitHub release deploys production through the workflow `.github/workflows/app-production.yaml`.

Before you publish, run `pnpm script:check-references` against the production database and fix every broken reference it reports.

Every database needs the partial unique index on `payout.lineItemId` (see [`../domain/campaigns.md`](../domain/campaigns.md)). `pnpm script:find-duplicate-payouts` lists line items with more than one payout and exits 1 while any exist; an admin resolves those by hand. Then `pnpm script:create-payout-line-item-index` creates the index. Both are safe to run again.
