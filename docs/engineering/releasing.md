# Releasing

Publishing a GitHub release deploys production through the workflow `.github/workflows/app-production.yaml`.

Before you publish, run `pnpm script:check-references` against the production database and fix every broken reference it reports.
