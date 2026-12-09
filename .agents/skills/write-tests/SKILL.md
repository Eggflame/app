---
name: write-tests
description: Choose the right kind of test for a behavior in the Eggflame app - integration, end to end, unit, property, model, golden, type or Stripe contract - and prove it fails when that behavior breaks. Use when adding or changing a test, when proving a fix or a feature, or when asked how to test something.
---

# Write tests

A test guards one behavior someone relies on. It fails when that behavior breaks, and only then. This skill picks the kind; the linked section of `docs/engineering/testing.md` says how to write it.

## Pick the kind

| The behavior | Kind | How |
|---|---|---|
| Crosses the database, Stripe, a webhook or an action guard | Integration, in `tests/integration/` | [Integration tests](../../../docs/engineering/testing.md#integration-tests) |
| A flow a person clicks through in the browser | End to end, in `tests/e2e/` | [End-to-end tests](../../../docs/engineering/testing.md#end-to-end-tests-playwright) |
| Pure logic with many inputs: money math, parsing, sorting | Property test, `*.property.test.ts` | [Property and model tests](../../../docs/engineering/testing.md#property-and-model-tests) |
| A lifecycle with rules over sequences of actions | Model test: `*.model.test.ts` on pure functions, `*.model.integration.test.ts` when steps cross the database or Stripe | [Property and model tests](../../../docs/engineering/testing.md#property-and-model-tests) |
| An output other people or systems depend on: the public API, an email, a Stripe request, a self-billed invoice | Golden, in `tests/integration/golden/` | [Golden tests](../../../docs/engineering/testing.md#golden-tests) |
| How real Stripe behaves, which the fake must copy | A differential scenario, which also runs on the fake in `pnpm test`; a Stripe contract test only for what a scenario cannot express. The sandbox half needs a key for a dedicated Stripe sandbox; CI runs it only weekly on `main` | [Differential tests](../../../docs/engineering/testing.md#differential-tests) |
| A value the compiler must refuse, such as `Major` where `Cents` goes | Type test, `*.types.test.ts` | [Type tests](../../../docs/engineering/testing.md#type-tests) |
| A small pure function with a few cases | Unit test next to the code | [Unit tests](../../../docs/engineering/testing.md#unit-tests-vitest) |

When two kinds fit, take the one higher in the table. A rule a machine can check on the source, without running it, is a check instead (`add-check` skill).

## Prove it

- Run the test without the change and see it fail for the reason you expect, then with the change and see it pass. That failure is the proof a PR shows.
- Agents run integration and end-to-end tests with `pnpm test:ci`. To update a golden, use `pnpm test:ci integration -u <path>`; for more model runs, `--runs <n>`. See [Agents run the heavy tiers in CI](../../../docs/engineering/testing.md#agents-run-the-heavy-tiers-in-ci).
- Do not wait for [mutation testing](../../../docs/engineering/testing.md#mutation-testing): it runs weekly on `main`. When an issue names a surviving mutant, write the test that asserts the behavior the mutant breaks. The next weekly report shows it killed.
- A test that guards no behavior goes (`prune-tests` skill).
