---
name: release
description: How to prepare a release of the Eggflame app — check main and its devserver deploys, pick the version, draft the GitHub release with its notes, list the database steps the maintainer runs first, and check the production deploy after the maintainer publishes. Also covers hotfix releases cut from a branch. Use when asked to release, ship or publish a new version, to prepare one, or to check a release's deploy.
---

# Releasing the app

Publishing a GitHub release deploys production: `app-production.yaml` and
`redirect-production.yaml` copy the devserver image of the release's
commit to Cloud Run, and build from source only when that image is
missing. `docs/engineering/releasing.md` explains how, and what to do when
a release doesn't deploy.

**Agents never publish a release** (`AGENTS.md`, "Shipping"), never run
the production scripts and never start the production workflows by hand.
Asked to release, ship or publish: prepare the draft (steps 1 to 4), hand
it to the maintainer, and check the deploy once they publish (step 5).

## 1. Check main

- `git fetch origin`. The release is the commit `origin/main` is at now:
  note its SHA (`git rev-parse origin/main`) and release exactly that.
- The runs for that commit passed: `gh run list --commit <sha>` shows the
  devserver deploys (and the CI run of its PR). A cancelled devserver run
  is fine when a newer merge replaced it; the release then builds from
  source. If one is still running, wait for it (`gh run watch <id>
  --exit-status`). A failed run stops the release: report it, don't
  release around it.
- Anything admins, brands or creators would notice since the last
  release? If not (docs, chores, tests only), don't release; say so.

## 2. Pick the version

- `gh release list -L 1` is the last release; `gh api
  repos/Eggflame/app/compare/<tag>...<sha> --jq
  '.commits[].commit.message | split("\n")[0]'` lists what came since.
- Tags are `vX.Y.Z`. While the app is on `v0.0.x`, every release bumps
  the last number; move to `0.1.0` or `1.0.0` only when the maintainer
  says so. The `version` in `package.json` is not kept in step with the
  tags; leave it.

## 3. List what must run on production first

Read what changed under `prisma/`, `src/scripts/` and
`docs/engineering/releasing.md` since the last release. List for the
maintainer each script that must run against the production database
before publishing: always `pnpm script:check-references`, plus any new
index, backfill or migration script and the order to run them in. You
never run them; the maintainer does, and fixes what they report.

## 4. Draft the release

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
  url`), the notes and the list from step 3, and stop. They publish it
  with `gh release edit vX.Y.Z --draft=false --latest` or in GitHub.

## 5. Check the deploy

Once the maintainer says it's published:

- `gh run list --workflow app-production.yaml -L 1` and the same for
  `redirect-production.yaml`, then `gh run watch <id> --exit-status` for
  each (a few minutes when it promotes the image).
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
  `main` with the same fix so it isn't lost.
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
