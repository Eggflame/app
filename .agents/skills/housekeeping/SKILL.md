---
name: housekeeping
description: Review a change in the Eggflame app repo for what no check can decide - the simplest solution, design, money and security risks, and how it looks next to the rest of the UI. Run the short pass before you say work is done, commit, or open a PR. Run the full pass when asked for housekeeping or a cleanup.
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
   Does new code sit in its feature, in the file for its layer?
4. **Money.** When the change touches invoices, payouts, transfers, fees
   or currencies: can a retry, a webhook, or a failure between the Stripe
   call and the database write move money twice, or leave money with no
   record? Does each lifecycle keep the gates in its `docs/domain/` file?
5. **Misuse.** When the change touches roles, another organization's
   data, the API, the webhooks, the redirect service, auth or secrets:
   read it as a person who wants to misuse it.
6. **Looks.** When the change alters what a person sees: compare it in
   the sandbox with the nearest page of the same kind, in both themes and
   at 375 px.
7. **Tests.** Does each new test fail when the behavior it names breaks?
8. **Docs.** Do `AGENTS.md`, `DESIGN.md` and `docs/` still match the code?

## Full pass: a folder, a feature or the repo

Ask the same questions over the wider area. For the whole repo, also run
the `ui-audit` skill and the #880 lines below. Ask the
maintainer before you remove a `script:*` entry: only they know if
production ran it.

## Until checked

Each group goes when its issue turns it into a check. Apply #876 to #879
in both passes, and #880 in a full pass over the whole repo.

### #876 Money

- Every Stripe write carries a key from `stripeIdempotencyKey`, and the test asserts the exact key.

### #877 Access

- Each page is behind `requireAdmin`, `requireBrand` or `requireCreator` (`src/lib/auth-helpers.ts`).
- Every brand or creator query takes the organization or creator from the session, never from the input.
- No secret is in a `NEXT_PUBLIC_` variable.

### #878 Structure and queries

- No feature reaches into another feature's `db.ts` without a reason.
- No database call in a loop: use one query with `in`.
- No list without a limit over something that grows.
- No unused parameter.

### #879 UI tokens and wording

- Colours are theme tokens (`src/app/globals.css`, `DESIGN.md`; emails use `src/emails/tokens.ts`), never a hex, `oklch()` or a palette class.
- An arbitrary value (`text-[13px]`, `p-[20px]`) needs a reason.
- Words are the terms in `docs/GLOSSARY.md`, never its banned synonyms.
- A page that loads shows a `Skeleton` in the shape of what comes (`loading.tsx`).

### #880 Upkeep

- Find out why an open Dependabot PR is red or waiting (`gh pr list --author app/dependabot`).
- Each new major from `pnpm outdated </dev/null`, at the root and in `services/redirect/`, gets an issue. Prisma 7 waits for a MongoDB driver adapter.
- Fix what `pnpm audit --prod </dev/null` (both packages) and the open Dependabot alerts report, or file an issue that says why not.
- Remove each `biome-ignore`, `@ts-expect-error`, `biome.json` override, `knip.json` ignore, `src/lib/component-canon.ts` exception or skipped test that the checks pass without.
- `better-auth` and `@better-auth/api-key` are pinned to the same exact version.
- `.node-version` and the `Dockerfile`s change their Node major together, and `@types/node` follows it.
- Each file, command or setting named in `.agents/skills/` and `AGENTS.md` still exists.

## Report

Say in one line of the PR what housekeeping changed, or that it found
nothing.
