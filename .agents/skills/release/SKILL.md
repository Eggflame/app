---
name: release
description: How to prepare a release of the Eggflame app — check main and its devserver deploys, pick the version, judge how risky the diff from the last release is, list everything the maintainer must change on production first, draft the GitHub release with its notes, and publish it when nothing needs a person first, and check the production deploy. Also covers hotfix releases cut from a branch. Use when asked to release, ship or publish a new version, to prepare one, or to check a release's deploy.
---

# Releasing the app

The app releases once per working day, from the newest commit that passed the devserver's e2e suite. Never approve a release, run the production scripts or start the production workflows. Publishing is safe: the deploy waits for the maintainer's approval in `release-approval`.

1. Run `pnpm release:prepare --dry-run` (`--target hotfix/vX.Y.Z` for a hotfix). A refusal stops the release: report it. `production.yaml` also refuses a commit whose devserver run ever rolled back; release a later commit instead.
2. Judge the risk and find the settings outside the repo with `docs/engineering/releasing.md`. If admins, brands and creators would notice nothing, say so and stop.
3. Asked only about risk, report and stop. Otherwise run the draft command the dry run printed.
4. Trim chores from the draft notes (`gh release edit <version> --notes-file <file>`, drafts only) and keep real brand and creator names out.
5. Give the maintainer the draft link, the notes, the verdict, the open issues left in the version's milestone, and only what still needs a person on production first, in order: settings outside the repo, and data a gate or a task will refuse. Index creation and other data tasks are not manual steps: the report lists them, and the release runs them after the one approval in `release-approval`. When that list is empty, publish the draft (`gh release edit <tag> --draft=false`) and tell the maintainer to read the plan in the log of `release-plan` and approve. Otherwise wait until they have made those changes, then publish.
6. After they approve, run `pnpm release:prepare --check` and report. If the `smoke` job failed, report the failed check and give the maintainer the rollback commands from its summary with the rollback verdict (`docs/engineering/releasing.md` § Smoke checks). Then run the `triage` skill: it closes the version's milestone, moves its open issues to the next version and plans the next releases.
