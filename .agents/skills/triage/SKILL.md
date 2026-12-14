---
name: triage
description: Triage and plan the Eggflame app's open GitHub issues - check each one is still real and not a duplicate, give it its issue type and area labels, split work bigger than one pull request, and plan the next daily releases as version milestones. Runs as a routine after each nightly release, and by hand. Use when asked to triage, sort, label or plan the issues or the next releases, after filing new issues, after a release, or when an issue has no milestone.
argument-hint: "[issue numbers]"
---

# Triage

The app releases every working day. Each release has a version milestone
(`v0.1.3`, `v0.1.4`, ...) that holds the 1 to 3 issues it ships. An open
issue without a milestone is untriaged or not planned yet, and triage
reads it again on every run. Triage plans the next 3 versions. It fixes
nothing.

## 1. Read the state

- The last release: `gh release list --limit 1 --exclude-drafts`.
- The plan: `gh api 'repos/{owner}/{repo}/milestones?state=open'` and the
  issues in each one.
- The queue: the issues you were given, or else
  `gh issue list --state open --search "no:milestone" --limit 500`. Skip
  a parent whose sub-issues hold the work.
- The issue type: `Bug` when something does not work as it should,
  `Feature` for a new or changed behavior for admins, brands or creators,
  and for a parent that holds a feature's decisions and sub-issues, and
  `Task` for maintenance, tooling or tests with no change people see.
  Set it with `gh issue edit <N> --type <Type>`.
- `gh label list`: an `area:` label for each part the work changes. A
  label without a prefix is for PRs only.
- `docs/roadmap.md` gives the order of the work.

## 2. Close out the released version

For each open version milestone that is not newer than the last
release, move its open issues to the next version, ahead of that
version's own issues, and close the milestone. A hotfix release can take
a planned version's number this way.

## 3. Triage each issue in the queue

Read the body, the comments and the linked issues and PRs. Then decide:

1. **Still real on `main`?** Read the code it names, and search merged PRs.
   Fixed: close it as completed and name the PR.
2. **Duplicate?** Search open and closed issues with its domain words. Keep
   the one with the better spec and close the other with `--duplicate-of`.
3. **Type and labels.** Fix the issue type and the areas from step 1.
   Remove each label without a prefix.
   Add `priority:now` to a bug that can move money wrongly, leave money
   with no record, or let someone see another organization's data.
4. **Size.** An issue is one pull request that a worker can build and
   prove in a day. Split a bigger one into sub-issues with
   `gh issue create --parent <N>`, each from the template with its own
   acceptance criteria, and set their order with `--blocked-by`. Plan the
   sub-issues, not the parent.
5. **Body.** The issue is a worker's spec. Add each missing section of its
   template in `.github/ISSUE_TEMPLATE/`: the bug template for a bug, the
   other for the rest. Keep every fact. Set a missing parent or blocker
   with `gh issue edit`. Never edit the body of an issue a workflow writes,
   such as the weekly upkeep issue: comment instead.
6. **Public repo.** Remove real data the issue holds (see `AGENTS.md`).
   A security bug states the impact, not the steps to exploit it. The edit
   history still shows the old text: list the issue under "Needs you".

## 4. Plan the next 3 versions

The next version is the last release with its patch number plus one.
Fill the open version milestones in order, then create the missing ones
up to 3 versions ahead (`gh api 'repos/{owner}/{repo}/milestones' -f
title=vX.Y.Z -f description=...`). The description says in one sentence
what admins, brands or creators get.

- A version holds 1 to 3 issues.
- `priority:now` comes first, then the roadmap order.
- An issue goes in a later version than each of its open blockers.
- A change to a money path or to `prisma/schema.prisma` ships alone in
  its version (see `docs/engineering/releasing.md` § Judge the risk).
- You may move a planned issue to another version or out of the plan,
  unless an open PR already works on it.

Every other issue stays without a milestone.

## 5. Report

Never wait for an answer: a routine has no one to answer. When a step
needs the maintainer, leave the issue without a milestone, comment once
on it with the reason, and list it under "Needs you". That covers:

- closing an issue as not planned,
- an issue whose fit or size you cannot decide from its body, the code
  and the roadmap,
- edit history that holds real data.

End with the plan, one table per version (issue, type and labels, why it
is there), then a table of what you changed or closed, then "Needs you".
When the maintainer is in the thread, ask the "Needs you" items in one
question, with your recommendation first.
