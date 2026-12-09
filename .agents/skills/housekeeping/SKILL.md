---
name: housekeeping
description: Review a change or a whole repo for what no check can decide, layer by layer - codebase shape, static analysis, tests, runtime checks, the feedback loop and agent instructions - and say which layer is weakest. Works in any repo; repo facts come from its AGENTS.md. Run the short pass before you say work is done, commit, or open a PR. Run the full pass when asked for housekeeping, a cleanup or an audit of the repo.
---

# Housekeeping

The repo's checks catch what a machine can decide. This pass is for the
rest. Fix what is small and clearly better. Open an issue for the rest.
"Nothing to tidy" is a fine answer.

Read the repo's `AGENTS.md` first: it names the check command, the money
paths, and whether a merge deploys. Where a step below names a skill and
the repo has none by that name, answer the question yourself.

## Short pass: the diff against the default branch

1. **Shortest solution.** Can existing code, a shared component or the
   platform replace most of the new code?
2. **Simpler.** Can code go without a loss of behavior: fewer branches,
   states or layers? No options or abstractions "for later". An
   abstraction must hide something real.
3. **One home.** Does each rule, format or constant live in one place, in
   the file for its layer? Does new code call a data-access function once
   per item in a loop or a map?
4. **Money.** On a money path: can a retry, a webhook, or a failure between
   the payment provider call and the database write move money twice, or
   leave money with no record? Does the flow keep the rules the repo's
   domain docs set for it? Does a test pin the idempotency key of each new
   write to the provider? If `AGENTS.md` names no money paths, treat any
   code that moves money as one.
5. **Misuse.** When the change touches roles, another tenant's data, an
   API, webhooks, auth or secrets: read it as a person who wants to misuse
   it. A query by a record id from the input also filters on the owner from
   the session.
6. **Looks.** When the change alters what a person sees: compare it in the
   running app with the nearest page of the same kind, in both themes and
   at phone width (`sandbox` skill).
7. **Tests.** Does each new test fail when the behavior it names breaks
   (`write-tests` skill)?
8. **Rules.** Did the change state a rule in prose that a check could
   decide? Make the check (`add-check` skill).
9. **Docs.** Do `AGENTS.md` and the docs still match the code?

## Full pass: a folder, a feature or the repo

Walk each layer. For each one, note what you fixed and what you filed.

1. **Codebase shape.** Can the types make a wrong state impossible to
   write: units of money, ids of different records, states of a lifecycle?
   Does each feature keep its own data access, and do the seams to outside
   services sit in one place each?
2. **Static analysis.** Which rule in a skill, `AGENTS.md` or a doc could
   a lint rule or a scan test decide (`add-check` skill)? Which allowlist
   or suppression can go now? Which lint override can go because lint passes without it?
   What does lint miss, such as a query per item hidden behind a function
   call in a loop?
3. **Tests.** Does the weight sit on tests that run the real code against
   a real database and a faithful fake of each outside service
   (`write-tests` skill)? Which tests only check which functions were
   called (`prune-tests` skill)? On the money paths, does mutation testing
   show surviving changes?
4. **Runtime.** Does something check the rules in the running system:
   health checks, reconciliation of the database with the payment
   provider, alerts? Which of them still run only by hand?
5. **Feedback loop.** Does one command check everything an agent needs,
   and does CI run the same? Are the checks fast enough to run on every
   change? Is there an open upkeep issue to work through? For a UI, run
   the `ui-audit` skill.
6. **Agent instructions.** Does each line in `AGENTS.md` and the skills
   hold judgment that no check can make? Does each command and path they
   name still exist? Delete a line that restates code.

Ask the maintainer before you remove a one-off script: only they know if
production ran it.

## Report

For the short pass, say in one line of the PR what housekeeping changed,
or that it found nothing. For the full pass, end with the weakest layer
and the next step for it.
