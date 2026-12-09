---
name: write-tests
description: Choose the right kind of test for a behavior in the Eggflame app - integration, end to end, unit, property, model, golden, contract or mutation - and write it so it fails when that behavior breaks. Use when adding or changing a test, when proving a fix or a feature, or when asked how to test something.
---

# Write tests

A test guards one behavior someone relies on. It fails when that behavior breaks, and only then. `docs/engineering/testing.md` has the setup and helpers of each kind; this skill picks the kind.

## Pick the kind

| The behavior | Kind | Section of `docs/engineering/testing.md` |
|---|---|---|
| Crosses the database, Stripe, a webhook or an action guard | Integration, in `tests/integration/` | Integration tests |
| A flow a person clicks through in the browser | End to end, in `tests/e2e/` | End-to-end tests (Playwright) |
| Pure logic with many inputs: money math, parsing, sorting | Property test, `*.property.test.ts` | Property and model tests |
| A lifecycle with rules over sequences of actions | Model test, `*.model.test.ts` | Property and model tests |
| An output other people or systems depend on: the public API, an email, a Stripe request, a self-billed invoice | Golden, in `tests/integration/golden/` | Golden tests |
| How real Stripe behaves, which the fake must copy | Stripe contract test, `pnpm test:contract` | Stripe contract tests |
| A small pure function with a few cases | Unit test next to the code | Unit tests (Vitest) |

When two kinds fit, take the one higher in the table. A rule a machine can check on the source, not by running it, is a check instead (`add-check` skill).

## Write it

- Assert what a caller or a person sees: rows in the database, the requests Stripe received, the page. Never which function was called or private state.
- Write the expected value by hand. A value computed with the code's own logic passes when the code is wrong.
- A money invariant gets a `describe` named `invariant: <the rule>`, with the rule taken from `docs/domain/`.
- Seed with `tests/helpers/seed.ts`, never with real data.

## Prove it

- Run the test without the change and see it fail for the reason you expect, then with the change and see it pass. That failure is the proof a PR shows.
- For money code, `pnpm test:mutation <path>` in a linked worktree shows the changes no test catches (Mutation testing). A surviving mutant that changes a result needs a test.
- A test that guards no behavior goes (`prune-tests` skill).
