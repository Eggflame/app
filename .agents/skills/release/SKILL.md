---
name: release
description: How to prepare a release of the Eggflame app — check main and its devserver deploys, pick the version, judge how risky the diff from the last release is, list everything the maintainer must change on production first, draft the GitHub release with its notes, and check the production deploy after the maintainer publishes. Also covers hotfix releases cut from a branch. Use when asked to release, ship or publish a new version, to prepare one, or to check a release's deploy.
---

# Releasing the app

Publishing a GitHub release deploys production: `production.yaml`
copies the devserver image of the release's commit to Cloud Run, and
builds from source only when that image is missing. `docs/engineering/releasing.md` explains how, and what to do when
a release doesn't deploy.

**Agents never publish a release** (`AGENTS.md`, "Shipping"), never run
the production scripts and never start the production workflows by hand.
Asked to release, ship or publish: prepare the draft (steps 1 to 5), hand
it to the maintainer, and check the deploy once they publish (step 6).
Asked only how risky a release is: do steps 1 to 4 and report.

## 1. Check main

- `git fetch origin --tags` (a hotfix tag is on no branch). The release is the commit `origin/main` is at now:
  note its SHA (`git rev-parse origin/main`) and release exactly that.
- The runs for that commit passed: `gh run list --commit <sha>` shows the
  devserver deploys (and the CI run of its PR). A cancelled devserver run
  is fine when a newer merge replaced it; the release then builds from
  source. A run whose `app-rollback` job ran means the devserver went back
  to the previous revision: don't release that commit, nor a later one
  until a devserver run after it passed. If one is still running, wait
  for it (`gh run watch <id> --exit-status`). A failed run stops the release: report it, don't
  release around it.
- Anything admins, brands or creators would notice since the last
  release? If not (docs, chores, tests only), don't release; say so.

## 2. Pick the version

- The base is the latest published release: `gh release list -L 1
  --exclude-drafts`. Not `git describe`: a hotfix tag is not on `main`.
  Its `production.yaml` run passed (`gh run list --workflow
  production.yaml -L 3`), so production runs that tag. If it failed,
  the base is the last release that deployed.
- `git log --oneline <tag>..<sha>` lists what came since. After a hotfix
  it also lists the twins of the hotfix PRs. `git diff <tag> <sha>` is
  what production will change from: judge risk on that tree diff.
- Tags are `vX.Y.Z`. While the app is on `v0.0.x`, every release bumps
  the last number; move to `0.1.0` or `1.0.0` only when the maintainer
  says so. The `version` in `package.json` is not kept in step with the
  tags; leave it.

## 3. Judge the risk

`git diff --stat <tag> <sha>` gives the size. Read the diff by area. For
a large diff, give each area to a worker with `git diff <tag> <sha> --
<paths>` and the questions, and have it report findings with file and PR.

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
- **High:** any of: a change outside the repo in step 4, a schema
  change the old revision cannot read, a first run of a changed
  production job, many money paths at once, or weeks of work in one
  release. Suggest how to cut the risk: release a smaller commit first,
  or run the scripts and the outside changes a day early.

For each point, name the PR, why it is risky, what to watch after the
deploy (log query, page, Stripe dashboard), and if a rollback to the
previous revision is safe. A rollback is not safe once the new code has
written data the old code cannot read, or has moved money.

## 4. List what must change on production first

You never make these changes; the maintainer does, before publishing.
List each with the order to do it in:

- Database: always `pnpm script:check-references`, plus each new index,
  backfill or migration script under `src/scripts/` and in
  `docs/engineering/releasing.md`.
- Environment and secrets: `git diff <tag> <sha> -- env.example
  services/redirect/env.example` and new
  reads in `git diff <tag> <sha> -- src services | grep -E
  '^\+.*process\.env[.[]'`. Each needs a value on the production
  Cloud Run service.
- Stripe: a change to the webhook events in `env.example` or the
  handlers means the production endpoints must subscribe to them. A
  new Stripe feature may need a setting in the live dashboard.
- Google Cloud and GitHub: new service accounts, roles, Cloud Run
  settings, GitHub environments or required reviewers named in the
  workflow diff.

## 5. Draft the release

```sh
gh release create vX.Y.Z --draft --target <sha> --title vX.Y.Z \
  --generate-notes
```

- Always create it as a draft, with `--target` the checked SHA (not
  `main`, which may have moved since).
- `--generate-notes` writes "What's Changed" from the merged PRs, as the
  earlier releases have it. Read it (`gh release view vX.Y.Z`): if there
  are many dependency bumps and chores, drop them from the list (`gh
  release edit vX.Y.Z --notes-file <file>`), so each line is about what
  changed for admins, brands or creators. Keep real brand and creator
  names out of the notes.
- Give the maintainer the draft's link (`gh release view vX.Y.Z --json
  url`), the notes, the verdict from step 3 and the list from step 4,
  and stop. They publish it
  with `gh release edit vX.Y.Z --draft=false --latest` or in GitHub.

## 6. Check the deploy

Once the maintainer says it's published:

- `gh run list --workflow production.yaml -L 1`, then `gh run watch <id>
  --exit-status` (a few minutes when it promotes the image).
- The deploy job's log says whether it promoted the devserver image or
  built from source. For the app, building from source means its image
  was missing: say so in your report. The redirect service usually
  builds from source; that's normal.
- `curl -sI https://app.eggflame.com/login` answers 200.
- Report the version, the release's link, the notes and how both
  services deployed.

## Hotfix releases

A fix that can't wait for what's on `main` is released from a branch
`hotfix/vX.Y.Z` cut from the last release's tag, as `v0.0.18` and
`v0.0.19` were. Only when the maintainer asks for a hotfix:

- `git worktree add .claude/worktrees/hotfix-vX.Y.Z -b hotfix/vX.Y.Z
  <last tag>`, make the fix there (with its test), and open a PR into
  `main` with the same fix so it isn't lost. Name that PR's branch
  `hotfix/<topic>` so it takes the hotfix lane
  (`docs/engineering/releasing.md`).
- Draft the release with `--target hotfix/vX.Y.Z`'s SHA. The notes say
  which release it is on top of and that it's cut from the branch, not
  from `main`, as the earlier hotfixes do.
- There's no devserver image for a branch commit, so the release builds
  from source.

## When it fails

Never move or reuse a published tag: production may already run it. Fix
the cause in a PR, and prepare the next version. A deploy that failed
leaves the previous version running: say so, and leave the retry and the
fallbacks in `docs/engineering/releasing.md` to the maintainer.
