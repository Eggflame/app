---
name: housekeeping
description: Review a change in the Eggflame app repo, or the whole repo, for what no check can decide, layer by layer - codebase shape, static analysis, tests, runtime checks, the feedback loop and agent instructions - and say which layer is weakest. Run the short pass before you say work is done, commit, or open a PR. Run the full pass when asked for housekeeping, a cleanup or an audit of the repo.
---

# Housekeeping

Lint, typecheck, knip and the tests catch what a machine can decide. This
pass is for the rest. Fix what is small and clearly better. Open an issue
for the rest. "Nothing to tidy" is a fine answer.

## Short pass: the diff against `origin/main`

1. **Shortest solution.** Can existing code in the feature or in
   `src/lib/`, a shared component, or the platform replace most of the
   new code?
2. **Simpler.** Can code go without a loss of behavior: fewer branches,
   states or layers? No options or abstractions "for later". An
   abstraction must hide something real.
3. **One home.** Does each rule, format or constant live in one place?
   Does new code sit in its feature, in the file for its layer? Does it
   call a `db.ts` function once per item in a loop or a map?
4. **Money.** When the change touches invoices, payouts, transfers, fees
   or currencies: can a retry, a webhook, or a failure between the Stripe
   call and the database write move money twice, or leave money with no
   record? Does each lifecycle keep the gates in its `docs/domain/` file?
   Does a test assert the exact idempotency key of each new Stripe write?
   `asCents` takes only a field (`cents-marker-reads-a-field` rule): is
   each new one read from the database or Stripe?
5. **Misuse.** When the change touches roles, another organization's
   data, the API, the webhooks, the redirect service, auth or secrets:
   read it as a person who wants to misuse it. A brand or creator query by
   a record id from the input also filters on the session's organization
   or creator.
6. **Looks.** When the change alters what a person sees: compare it with
   the nearest page of the same kind, in both themes and at 375 px
   (`sandbox` skill).
7. **Tests.** Does each new test fail when the behavior it names breaks
   (`write-tests` skill)?
8. **Rules.** Did the change state a rule in prose that a check could
   decide? Make the check (`add-check` skill).
9. **Docs.** Do `AGENTS.md`, `DESIGN.md` and `docs/` still match the code?

## Full pass: a folder, a feature or the repo

Walk each layer. For each one, note what you fixed and what you filed.

1. **Codebase shape.** Can the types make a wrong state impossible to
   write: ids of different records, states of a lifecycle? Does each
   feature keep its own `db.ts`, and does each outside service sit behind
   its seam in `src/lib/`?
2. **Static analysis.** Which rule in a skill, `AGENTS.md` or a doc could
   a rule in `lint/` or a scan test decide (`add-check` skill)? Which
   allowlist entry or suppression can go now? Which `biome.json` override
   can go because lint passes without it? What does lint miss, such as a
   `db.ts` call per item hidden behind another function in a loop?
3. **Tests.** Does the weight sit on integration and end-to-end tests
   (`write-tests` skill)? Which unit tests only check which functions were
   called (`prune-tests` skill)? Which surviving mutants on the money paths
   in the latest weekly mutation report (`mutation.yaml`) have no issue yet?
4. **Runtime.** Which money or access invariant has no check in the
   running app, such as a guard that refuses the bad state or the
   devserver health check? Does the reconciler
   (`pnpm script:reconcile-money`) still cover every kind of record that
   Stripe and the database share?
5. **Feedback loop.** Is `pnpm verify` still the one command an agent
   needs, and does CI run the same? Are the e2e shards still fast and
   even? Work through the open "Weekly upkeep" issue, which
   `.github/workflows/upkeep.yaml` writes. Run the `ui-audit` skill.
6. **Agent instructions.** Does each line in `AGENTS.md` and
   `.agents/skills/` hold judgment that no check can make? Does each
   setting or non-`pnpm` command they name still exist? Delete a line that
   restates code.

Ask the maintainer before you remove a `script:*` entry: only they know if
production ran it.

## Report

For the short pass, say in one line of the PR what housekeeping changed,
or that it found nothing. For the full pass, end with the weakest layer
and the next step for it.
