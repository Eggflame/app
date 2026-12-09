---
name: triage
description: Triage the Eggflame app's open GitHub issues - check each one is still real and not a duplicate, give it its type and area labels, put it in a release milestone or Backlog, and close what is fixed or duplicated. Use when asked to triage, sort, label or plan the issues, after filing new issues, or when an issue has no milestone.
argument-hint: "[issue numbers]"
---

# Triage

An open issue without a milestone is untriaged. Triage gives each one its
labels and one milestone, so the queue empties. It files nothing new and
fixes nothing.

## 1. Read the queue and the taxonomy

- The queue: the issues you were given, or else
  `gh issue list --state open --search "no:milestone" --limit 200`.
- `gh label list`: the description says what each label is. Use one
  `Type:` label and an `Area:` label for each part the work changes, at
  least one. Never put a `PR:` label on an issue.
- `gh api 'repos/{owner}/{repo}/milestones?state=open'`: each release
  milestone's description says what it holds and its rules. `Backlog` holds
  issues that are kept but not planned for a release.
- `docs/roadmap.md` gives the order of the work.

## 2. Triage each issue

Read the body, the comments and the linked issues and PRs. Then decide:

1. **Still real on `main`?** Read the code it names, and search merged PRs.
   Fixed: close it as completed and name the PR.
2. **Duplicate?** Search open and closed issues with its domain words. Keep
   the one with the better spec and close the other with `--duplicate-of`.
3. **Labels.** Fix the type and areas from step 1. Remove each `PR:` label
   and each `Type:` label past the first one that fits.
4. **Milestone.** Put it in the open release milestone whose description
   fits, else in `Backlog`. A bug that can move money wrongly, leave money
   with no record, or let someone see another organization's data goes in
   the earliest open release milestone.
5. **Body.** The issue is a worker's spec. Add each missing section of its
   template in `.github/ISSUE_TEMPLATE/`: the bug template for a bug, the
   other for the rest. Keep every fact. Set a missing parent or blocker
   with `gh issue edit`. Never edit the body of an issue a workflow writes,
   such as the weekly upkeep issue: comment instead.
6. **Public repo.** Remove real data the issue holds (see `AGENTS.md`).
   A security bug states the impact, not the steps to exploit it. The edit
   history still shows the old text, so ask the user to delete it there.

## 3. Ask, then report

Do every step above yourself. Ask the user, in one question with your
recommendation first, only for:

- closing an issue as not planned,
- a new release milestone, or moving an issue out of a release milestone
  it already had,
- a fit you cannot decide from the milestone descriptions and the roadmap.

End with one table: issue, labels, milestone, and what you changed or
closed.
