# Eggflame app

The ops console for an influencer marketing agency: admins run campaigns, invoice brands and pay creators; creators use their own app at `/creator`. Next.js 16 (App Router, server actions via next-safe-action), React 19, Prisma 6 on MongoDB, Better Auth, Stripe Invoicing and Connect. Real money moves through Stripe, so take extra care in payment code.

This file holds what is true for everyone who works here, human or agent. Your own instructions decide how you plan, when you open a PR and who approves a merge. The rules under "Rules for everyone" hold whatever those say.

## For your workflow

- Check command: `pnpm verify`. Work is done when it passes.
- Money paths: `src/features/{payouts,invoices,self-billed-invoices,money-reconciler}/`, every `stripe.ts` and `webhooks.ts`, `src/app/api/stripe/`, `src/api/routes/{invoices,payouts}.ts`, `src/features/campaigns/{draft-invoice,invoice-totals,replacement-invoice}.ts`, `src/lib/money.ts`, `src/lib/stripe-webhook.ts`, `src/lib/stripe-idempotency.ts`, `src/config/money.ts`, `src/config/stripe-api-version.ts`.
- Deploys to production on merge: no. A merge to `main` deploys only the devserver. Production deploys only from a published GitHub release.

## Rules for everyone

- Merge only through the merge queue with `gh pr merge <N> --squash`.
- Agents never deploy or touch production data by hand. An agent may publish a release (`"releases": "agent"` in `permissions.json`): every release check runs first, and a release that would change data or changes money or release code waits until a maintainer approves it in `release-approval`.
- Issues, PRs and commits hold no real data: no real brand or creator names, email addresses, bank or tax details, amounts, Stripe ids, tokens or keys. Use the sandbox's seeded data.
- A change to how money moves names the rule it follows in its `docs/domain/` file, or updates that file in the same PR.
- When a check fails, follow its message. Do not add an exception to get past it.
- Prefer a lint rule or a test over prose. When a machine can check a rule, write the check, not a line in this file, a skill or a doc. Its failure message says what to do instead. Keep prose for judgment that no check can make.

## Commands

- `pnpm install`, then `pnpm db:generate`, also in every new worktree. Typecheck and tests need the generated Prisma client in `generated/prisma/`.
- `pnpm dev`: needs a `.env` from `env.example` and a MongoDB.
- `pnpm typecheck`: runs `next typegen`, then `tsrs`, a faster checker that reports the same errors as `tsc`.
- `pnpm lint`: Biome, then knip for unused files, exports and dependencies (config in `knip.json`). `pnpm format` writes Biome fixes.
- `pnpm test`: Vitest unit tests. No database, Stripe or network needed.
- `pnpm test:integration`, `pnpm test:e2e`: the integration tier (real server actions, database code and webhooks against an in-memory MongoDB and the fake Stripe) and the Playwright suite. Not part of `pnpm verify`. An agent runs the integration tests and specs it touches locally; one machine-wide memory limit queues heavy runs, and the full suites run in PR CI. See `docs/engineering/testing.md` § Heavy local runs share one memory limit.
- `pnpm test:mutation [path]`: refuses to run outside CI. Mutation testing is a weekly report on `main` and never blocks a pull request; on any other branch the workflow does nothing. Run it by hand with `gh workflow run mutation.yaml --ref main -f path="<paths>"`. See `docs/engineering/testing.md` § Mutation testing.
- `pnpm verify`: runs db:generate, then lint, typecheck and unit tests in parallel.
- `pnpm sandbox start`: this checkout's own copy of the app as a production build, with seeded data and fake Stripe (`--dev` for hot reload, `--keys` for the keys in `.env.local`). `pnpm sandbox shots` takes screenshots of any routes at desktop and phone size, in light and dark. Use the `sandbox` skill to look at a UI or flow change.
- `pnpm shots:states [page]`: screenshots every state of the page state tests (`*.states.test.tsx`) in light, dark and phone size, without the sandbox. See `docs/engineering/testing.md` § Page state tests.
- `pnpm build`
- `pnpm worktrees:clean`: lists the worktrees of merged or closed work that hold nothing unsaved. It deletes only with `--apply`.
- `services/redirect/` is a separate package with its own lockfile and scripts. Run `pnpm install`, `pnpm typecheck` and `pnpm test` inside it. The root commands and `tsconfig.json` do not see it.

## Structure

- `src/features/<feature>/`: the domain code. `db.ts`, `stripe.ts`, `webhooks.ts`, `schema.ts`, server actions in `actions/`, UI in `components/`.
- `src/app/`: pages only fetch and compute. JSX lives in feature components.
- `src/api/`: the public Hono API, served at `/api/v0`.
- `src/lib/`: infrastructure seams (`prisma`, `stripe`, `logger`, `safe-action`, `money`).
- `services/redirect/`: the short link redirect service for tracked links.
- `docs/PRODUCT.md` and `docs/GLOSSARY.md`: product principles, scope boundaries, and canonical domain terms.
- `docs/roadmap.md`: the order of the work. `docs/decisions.md`: why it is in that order, as dated entries. `docs/*-design.md`: features still being designed.
- `docs/domain/`: decisions per domain (`docs/domain/billing.md`, `docs/domain/campaigns.md`, `docs/domain/self-billed-invoices.md`, `docs/domain/stripe-connect.md`, `docs/domain/tracked-links.md`, `docs/domain/api.md`). Read the matching file before you change that domain.
- `docs/engineering/`: conventions (`docs/engineering/frontend.md`, `docs/engineering/testing.md`, `docs/engineering/rich-text.md`, `docs/engineering/releasing.md`, `docs/engineering/logging.md`, `docs/engineering/previews.md`). `DESIGN.md` holds the design tokens.

## Conventions and gotchas

- Mount every server action on a client from `src/lib/safe-action.ts`. `src/features/action-clients.test.ts` pins each action file to its client and lists the clients, so add a new action to its table.
- Money is `Cents` (integer cents) everywhere except a form, which holds `Major`. Cross only with `toCents` and `toMajor` in `src/lib/money.ts`, mark a field read from the database or Stripe with `asCents`, and compute with the cents helpers there.
- Stripe is the source of truth for invoices and transfers. Call Stripe first, then mirror to the database. Build idempotency keys with `stripeIdempotencyKey` in `src/lib/stripe-idempotency.ts`. Tests assert the exact key, because it makes a retry safe.
- The Stripe API version is pinned in `src/config/stripe-api-version.ts`. Fakes and fixtures must match it, so a `stripe` update comes with the fake updated. When the fake or the Stripe calls change, run `pnpm test:contract` (CI runs it only weekly on `main`; see `docs/engineering/testing.md`), and say so if you could not.
- Use a dependency already in `package.json`, or the platform, before you add one. A dependency of `services/redirect/` goes in its own `package.json`.
- Check a UI or flow change in the running app with the `sandbox` skill.
- Repo skills live in `.agents/skills/`; `.claude/skills` is a symlink to it.
- Agent command rules live in `permissions.json`, each with its reason. `.claude/settings.json` copies its patterns, and `scripts/agent-permissions.test.ts` fails when they differ. A pull request that changes either file, `AGENTS.md` or `CLAUDE.md` fails the `agent-rules` job unless TimEvci or egges opened it.
- Test integration and end to end first. A unit test is for pure logic. A behavior that crosses the database, Stripe or an action guard gets an integration test in `tests/integration/`.
- Unit tests mock `@/lib/prisma`, `@/lib/stripe`, `@/lib/logger` and `@/lib/safe-action` with `vi.mock` and no factory. The shared mocks live in `src/lib/__mocks__/`. Build fixtures with `resolve()` from `src/test/helpers.ts`.
- `src/lib/component-canon.test.ts` enforces shared UI components such as `StatusBadge` and `EntityHeader`. See `src/lib/component-canon-checklist.md`.
- Data tables navigate with one `onRowClick` on the table. Cells never hold links.
- Each linked git worktree gets its own ports for the sandbox and the e2e suite, so they run side by side.
- `next dev` writes the Next.js block at the end of this file. Keep it as is, or `next dev` adds it back.

## Shipping

- `devserver.yaml` runs on pull requests, in the merge queue and on `main`. Its `gate` job is the required check. `.github/scripts/changed-paths.sh` decides which jobs run from the changed files.
- On a pull request it runs the app checks (lint, typecheck, the unit tests the change reaches (see `tests/setup/unit-scope.ts`), and the Playwright suite whose shards also run the integration tests and the image smoke check; a UI-only change runs only its affected specs and integration tests in only as many shards as they need, see `tests/setup/affected.ts`), the app image build and the Playwright suite when `Dockerfile` or `.dockerignore` changes, and the redirect checks. A change to any workflow file runs every job. The merge queue runs the app checks with all unit tests, all integration tests and the image build and smoke check, but no Playwright tests: the pull request run passed them.
- A merge to `main` deploys the app and the redirect service to their devservers on Cloud Run. The app's merge queue run deploys a devserver revision without traffic, and the merge shifts traffic to it. A merge that deploys the app then runs the full Playwright suite against the deployed app image. When the devserver health check or that suite fails, the devserver goes back to the revision that served before, and production refuses that commit.
- A pull request from a branch in this repo with the `preview` label deploys a preview of the app. See `docs/engineering/previews.md`.
- Hotfix lane: a pull request from a `hotfix/` branch of this repo into `main` runs only the critical e2e specs (`CRITICAL_SPECS` in `tests/setup/shards.ts`) and, when it changes app code, all integration tests. Its merge goes through the queue and the deploy like any other.
- Dependabot opens only minor and patch updates, no majors and no security updates. The weekly upkeep issue lists new majors and open Dependabot alerts.
- CodeQL (`actions`, `javascript-typescript`) runs in the same workflow: on pull requests that change code or workflows, on every push to `main`, and weekly. The weekly run starts nothing else.
- A published GitHub release deploys both to production (`production.yaml`). See `docs/engineering/releasing.md`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
