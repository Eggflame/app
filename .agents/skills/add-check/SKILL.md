---
name: add-check
description: Turn a rule into a check that fails the build - a type, a Biome rule, a GritQL lint rule in `lint/`, or a scan test over the source. Use when a rule could be enforced by a machine, when an agent repeats a mistake, when a line in a skill, `AGENTS.md` or a doc states something a check could decide, or when asked to add a lint rule.
---

# Add a check

A check replaces prose: once it lands, delete the line in the skill, `AGENTS.md` or doc that stated the rule, in the same PR.

## Pick the form

Take the first form that can decide the rule:

1. **A type**, when the compiler can make the wrong state impossible to write. Prove it with a type test (`write-tests` skill).
2. **A Biome rule** that ships with Biome. Turn it on in `biome.json`.
3. **A GritQL rule** in `lint/`, when the rule is a pattern in one file: a call without an option, an import from a forbidden place, an expression in the wrong layer.
4. **A scan test**, when the rule spans files or needs a table: each action on its client (`src/features/action-clients.test.ts`), each page behind its guard (`src/lib/page-guards.test.ts`), which feature may import which `db.ts` (`src/features/feature-db-imports.test.ts`), suppressions with a reason (`src/suppressions.test.ts`).
5. **A behavior test** (`write-tests` skill), when only running the code shows the rule holds.

Prose stays only for judgment no form above can make.

## A GritQL rule

- One rule per file in `lint/`, named for what it forbids (`no-unbounded-find-many.grit`). Register it in `biome.json` under `plugins`, with `includes` when it applies only to part of the tree.
- The message says what to do instead. When the rule allows deliberate exceptions, it also names the `biome-ignore` to use, as `lint/no-unbounded-find-many.grit` does.
- Prove it in `lint/rules.test.ts`: a fixture that the rule must flag, with the count of diagnostics, and a fixture of the right way that it must pass. Add the near misses you thought of to the passing fixture.
- `pnpm lint` runs Biome with `--error-on-warnings`, so a rule that matches existing code fails the build at once.

## A scan test

- List the files with `git ls-files`, or walk one directory, and read them as text. Skip `__mocks__` and tests unless the rule is about them.
- The failure lists each offending `file:line` and what to do instead.
- Test the matcher itself on small strings too, as `src/suppressions.test.ts` does, so a broken regex cannot pass the whole repo by matching nothing.
- A regex that can backtrack on long input is a red CodeQL check. Keep alternatives from overlapping.

## Existing violations

- Fix the ones whose fix is trivial and changes no behavior.
- Put the rest on an allowlist in the test, or behind a `biome-ignore` with the reason, and file one issue that lists them. Never change money, auth or Stripe behavior in the PR that adds the check.

## Done

- The check fails on the bad fixture and passes on the good one.
- `pnpm verify` passes.
- The prose the check replaces is gone. When it was a group under "Until checked" in the `housekeeping` skill, remove the group and close its issue in the PR.
