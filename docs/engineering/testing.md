# Testing

Three layers: Vitest unit tests colocated with source, a Vitest integration tier that runs the real server code against an in-memory MongoDB and the fake Stripe, and a fully sandboxed Playwright end-to-end suite that boots the real production build.

**Integration and end-to-end first. Unit tests only for pure logic.** A behavior that crosses the database, Stripe or an action guard is tested in the integration tier or end to end. A unit test that mocks the database, Stripe or the action clients is deleted once an integration test guards the same behavior.

```bash
pnpm test              # Vitest unit tests, single run
pnpm test:tooling      # Vitest tests of CI, deploy, sandbox and test tooling
pnpm test:watch        # Vitest in watch mode
pnpm test:integration  # Vitest integration tier (in-memory MongoDB, fake Stripe)
pnpm test:e2e          # Playwright (boots the whole sandbox)
pnpm test:e2e:ui       # Playwright UI mode
```

### Agents run the heavy tiers in CI

The local loop is `pnpm verify`. An agent runs integration, end-to-end and screenshot checks on free CI runners, not on the shared machine:

```bash
pnpm test:ci integration [-u] [--runs <n>] [tests/integration/<path>...]
pnpm test:ci e2e [tests/e2e/<spec> tests/api/<spec>...]   # no spec runs the whole suite
pnpm test:ci shots [--persona admin|brand|creator] <route>...
```

It tests the pushed HEAD of the current branch, so push first. It starts [`agent-checks.yaml`](../../.github/workflows/agent-checks.yaml), waits, prints the failing tests, and downloads the artifacts to `reports/ci/<run id>/`: for e2e a merged Playwright report with traces, for shots the PNGs. It exits 1 when the run fails or runs no test. A run uses at most 2 jobs, which [`agent-checks.test.ts`](../../scripts/agent-checks.test.ts) pins, because GitHub Free runs 20 jobs at a time and the merge queue needs about 7 per entry. The e2e run builds from source in each of its 2 shards, so the whole suite takes longer than in a pull request run. Use `pnpm test:ci e2e` to iterate on the specs you chose. Do not run the whole suite right before you open a pull request: the pull request run does that. `pnpm test:integration`, `pnpm test:e2e` and `pnpm test:e2e:ui` refuse in an agent shell (`AI_AGENT` or `CLAUDECODE` set, `CI` unset) and print the matching `pnpm test:ci` command. They still work for a person and in CI. [`heavy-tests.test.ts`](../../scripts/heavy-tests.test.ts) pins this. Mutation testing and the sandbox do not go through them.

CI ([`.github/workflows/devserver.yaml`](../../.github/workflows/devserver.yaml)) runs in parallel on every pull request that changes app files: `quality` (lint, typecheck, unit tests) and `e2e`, the Playwright suite split into up to 5 shards of 4 workers. `e2e-plan` counts the shards first: the fewest whose heaviest share is no heavier than a fifth of the full suite (`tsx tests/setup/shards.ts count 5 specs.txt`), so a narrowed run starts fewer jobs and a run of all integration tests starts all 5. `e2e-plan` runs only when [`.github/scripts/can-narrow.sh`](../../.github/scripts/can-narrow.sh) says the change can narrow; a full run or a hotfix starts all 5 shards at once without waiting for it. `affected.test.ts` fails when that quick check would block a change `affected.ts` narrows. Each shard first runs its share of the integration tests (`vitest --shard`), while `app-image` builds the image it waits for, so the integration tier costs no job of its own. [`tests/setup/shards.ts`](../../tests/setup/shards.ts) splits the tests by the durations in [`tests/setup/e2e-durations.json`](../../tests/setup/e2e-durations.json), because Playwright's `--shard` splits by test count and `campaigns.spec.ts` alone holds a quarter of the run. Refresh that file from a CI run after large changes to the suite: merge the shards' blob reports with `--reporter json`, then run `tsx tests/setup/shards.ts update <report.json>`. A test with no recorded duration counts as the median one. MongoDB keeps its data in `/dev/shm` (`E2E_MONGO_DB_PATH`). A failed test runs once more and records a trace on that retry; a test that passes only on its retry still fails the run (`failOnFlakyTests`). A trace on every first run cost about a quarter of a shard's CPU. The shards' times differ by more than the plan predicts, because GitHub gives a job one of several CPU models and the slowest ran the same tests about 37% slower than the fastest. In CI a shard stops after 10 failed tests (`maxFailures`), so a broken app cannot run every test twice into the job timeout. When a shard fails, `e2e-report` merges the shards' blob reports into one `playwright-report` artifact. `app-image` builds the app's Docker image once and uploads it as an artifact named after the commit's tree. The `e2e` shards load that image and test it, so no shard runs `next build`. Shard 1 first runs the image smoke check ([`scripts/smoke-image.sh`](../../scripts/smoke-image.sh)) against a MongoDB of its own. Each tier is its own step of the shard, `Integration tests`, `Smoke check of the app image` or `End-to-end tests`, so a failed run names the tier, and a failed tier does not stop the next. A merge to `main` deploys the same image when the merge queue run that built the landed commit has it, or else when a successful pull request run from this repository built it for the same tree at the merged pull request's final head commit; otherwise the deploy builds from source (see [releasing.md](releasing.md)).

On a pull request, `quality` runs only the unit tests that the change reaches. [`tests/setup/unit-scope.ts`](../../tests/setup/unit-scope.ts) passes the changed files to `vitest related`, which follows the module graph to the tests that import them. It adds the tests that read repo files they do not import, and the tests that import a `src` module that lists source files. Those added tests come from both projects, so `quality` runs the narrowed set without a `--project` filter. A change the module graph cannot trace runs every unit test: a deleted file, a file that is not a module, a file outside `src`, `scripts`, `lint` and `tests` (the configs, `package.json`, the lockfile, the Prisma schema), the unit test setup in `src/test/`, or a `__mocks__` file. A full run covers only the `app` project. `quality` also runs the whole `tooling` project when the `tooling` output of [`changed-paths.sh`](../../.github/scripts/changed-paths.sh) is true. The merge queue runs both projects in full. [`tests/setup/affected.ts`](../../tests/setup/affected.ts) narrows the other tiers when every changed file is a component in one of its feature areas that names no money or auth term, or is a test: `e2e` runs the specs that mention the area, the changed specs and the money and auth core, and the shards run the integration tests related to the changed files. Any other change runs everything, and so does a hotfix pull request for its integration tests. The merge queue (`merge_group`) runs `quality` with all unit tests, `app-image`, and `integration`: all integration tests in 2 shards, and in shard 1 the image smoke check. It runs no Playwright test, because the pull request run passed them. After the merge, `e2e-after-deploy` runs the full Playwright suite in 4 shards against the image the devserver now runs, and a failure sends the devserver back to the revision that served before (see [releasing.md](releasing.md#end-to-end-tests-after-the-deploy)). [`workflows.test.ts`](../../scripts/workflows.test.ts) pins this. The `gate` job is the one required check: it fails when any job it needs failed or was cancelled, and a skipped job counts as passed. The standalone redirect service has its own `redirect-quality` job in the same workflow, since the root install and root config do not reach it. It runs on pull requests and in the merge queue; a merge to `main` that changes the service deploys it without checking it again.

On every pull request and in the merge queue, the `changes` job scans the change for secrets with gitleaks and [`.gitleaks.toml`](../../.gitleaks.toml): each commit of a pull request, so a key that a later commit removes still fails. When a workflow, a composite action or `dependabot.yml` changes, it also lints the workflows with actionlint and audits them with zizmor ([`.github/zizmor.yml`](../../.github/zizmor.yml), [`.github/actionlint.yaml`](../../.github/actionlint.yaml)). These are steps, not jobs, because GitHub Free runs at most 20 jobs at a time. [`install-tool.sh`](../../.github/scripts/install-tool.sh) pins each scanner by version and SHA-256; Dependabot does not update them.

A branch can read a cache only from itself or from `main`, and these jobs never run on `main`. So only the `cache` job saves caches. It runs on `main` when a lockfile or the deployed app changes, and weekly, then deletes its superseded keys. It saves these caches:

- the pnpm store, restored by [`setup-pnpm`](../../.github/actions/setup-pnpm/action.yml);
- the Chromium headless shell and the MongoDB binary, restored by [`e2e-tools`](../../.github/actions/e2e-tools/action.yml);
- the Next.js build cache (`.next/cache`), restored by [`next-cache`](../../.github/actions/next-cache/action.yml) so `app-image` builds warm;
- the Vitest caches (transformed modules and test durations), restored by [`vitest-cache`](../../.github/actions/vitest-cache/action.yml) so `quality` runs the unit tests warm. A change to only tests or test config does not refresh them, so those modules stay cold until the next app change.

Every other job only restores them, and downloads what a restore misses. [`src/ci-caches.test.ts`](../../src/ci-caches.test.ts) fails if any other job saves a cache, because per-PR caches fill the repository's 10 GiB cache limit. The `e2e` shards run on the bare runner, not in the Playwright image, because the image pull cost more than the caches restore. `MONGOMS_DISABLE_POSTINSTALL` keeps `pnpm install` from downloading MongoDB in every job; `e2e-tools` fetches it only for the shards.

## Unit tests (Vitest)

**Config:** [`vitest.config.ts`](../../vitest.config.ts). Node environment, `vite-tsconfig-paths` for the `@/*` aliases, and tests are colocated: `src/**/*.test.ts` next to the module under test. The config has two projects. `app` holds the tests of the app. `tooling` holds the tests of CI, deploy, sandbox and test tooling: `scripts/`, `tests/setup/`, `tests/sandbox/`, `tests/isolation/` and the test files at the `src/` root that the config names in `TOOLING_TESTS_AT_SRC_ROOT`. Any other test at the `src/` root runs in `app`, so a new one is never skipped; [`vitest-projects.test.ts`](../../tests/setup/vitest-projects.test.ts) fails when a root test is in no project or in both. A test that scans app files for a rule, such as the release-age scan in [`src/test/release-age.test.ts`](../../src/test/release-age.test.ts), belongs in `app`, because an app-only change skips `tooling`. `pnpm test` runs `app`, and `tooling` too when a file differs from `origin/main` (committed, uncommitted or untracked) for which [`changed-paths.sh`](../../.github/scripts/changed-paths.sh) prints `tooling=true`: any file outside `src/`, `public/`, `prisma/`, `lint/`, `tests/integration/`, `tests/fakes/` and `tests/contract/`, a test file at the `src/` root, or `src/test/`. `pnpm test:tooling` runs `tooling` alone, and `pnpm test <filter>` runs both projects. `pnpm test` also picks up `tests/fakes/**/*.test.ts`: the fake Stripe server ([`tests/fakes/fake-stripe.test.ts`](../../tests/fakes/fake-stripe.test.ts)) is itself unit-tested, because e2e assertions are only as trustworthy as the fake they run against.

Test files share workers (`isolate: false`) so that each dependency loads once per worker. [`src/test/setup.ts`](../../src/test/setup.ts) resets source modules, env, timers and the `globalThis` singletons before each file. A dependency's own state survives into the next file, so a test that changes it must restore it.

Unit tests never touch a database, Stripe, or the network. They cover pure modules directly and everything else through hoisted mocks at the `src/lib` seam.

### Pure modules

Mappers, schemas, formatters and config are tested by calling them directly, e.g. [`src/features/invoices/db.test.ts`](../../src/features/invoices/db.test.ts) exercises the `toEnrichedInvoice` row mapper with fabricated Prisma rows and [`src/features/invoices/stripe.test.ts`](../../src/features/invoices/stripe.test.ts) does the same for the Stripe field extractor.

### Mocking at the lib seam

Modules that call infrastructure are tested with hoisted `vi.mock` calls for `@/lib/prisma`, `@/lib/stripe` and `@/lib/logger`, each resolving to a shared mock made of `vi.fn()`s, so the real feature code (`db.ts`, `stripe.ts`, `webhooks.ts`) executes against the mocks and assertions can pin down the exact queries and API calls it makes. See [`src/features/brands/db.test.ts`](../../src/features/brands/db.test.ts): it asserts the literal `where`/`select` shape passed to `db.invoice.findFirst`, not just the return value.

House rules visible across the suite:

- **Shared mocks live in [`src/lib/__mocks__/`](../../src/lib/__mocks__).** `vi.mock("@/lib/prisma")`, `vi.mock("@/lib/stripe")`, `vi.mock("@/lib/logger")` and `vi.mock("@/lib/safe-action")` take **no factory**; Vitest resolves each to the adjacent `__mocks__` module. The prisma and stripe mocks are auto-vivifying proxies, so `db.<model>.<method>` and `stripe.<resource>.<method>` mint a `vi.fn()` on first access and the shared files never need editing when a test reaches a new model or endpoint. The stripe mock re-exports the **real** `stripeEpochToDate` through `vi.importActual`, so no test re-implements it.
- **`resolve()` over raw `mockResolvedValue`.** [`src/test/helpers.ts`](../../src/test/helpers.ts) exports `resolve(db.invoice.findUnique, {...})` and a `reject(fn, error)` twin. The fixture is typed as a deep partial of the real return type, so a typo in a field name is caught instead of erased by a cast.
- **`as never` casts** where a fixture has to satisfy a concrete external interface (`Stripe.Invoice` and friends), or where a deliberately invalid input is pushed through a typed signature.
- **Fake timers for date logic.** Tests that depend on "now" use `vi.useFakeTimers({ now })` (e.g. [`src/features/invoices/payment-terms.test.ts`](../../src/features/invoices/payment-terms.test.ts)) so due-date arithmetic is deterministic.
- **Exact-call assertions.** Calls to Stripe are asserted with full argument lists, including idempotency keys (`{ idempotencyKey: "invoice-inv_1-admin-finalize-finalize" }`), because those keys are behaviour: they are what makes a retried action safe.
- **Ordering matters.** Where sequencing is the point (Stripe first, DB mirror second), tests compare `mock.invocationCallOrder` rather than just call counts.

### Server action tests

Every action test starts with `vi.mock("@/lib/safe-action")`, which swaps the three next-safe-action clients for the stubs in [`src/lib/__mocks__/safe-action.ts`](../../src/lib/__mocks__/safe-action.ts) (see [`src/features/auth/actions/login.test.ts`](../../src/features/auth/actions/login.test.ts)). The clients stay **distinguishable**, and each one:

- applies its real guard first: `sessionActionClient` returns `{ serverError: "Unauthorized" }` for a signed-out actor, `adminActionClient` also for a non-admin one, `actionClient` guards nothing
- runs the **real Zod schema** via `schema.parse`, returning `{ validationErrors }` on failure, so the validation boundary is tested for free
- runs the **real handler** with the `ctx` its client would build (`user` + `session`, plus `platform` for the admin client)
- mimics the next-safe-action result envelope: `{ data }` on success, `{ serverError: message }` when the handler throws `ActionError`
- **rethrows anything that is not an `ActionError`**, deliberately: unexpected exceptions must fail the test loudly instead of being swallowed into an envelope

The actor those guards read is mutable module state in [`src/test/actor.ts`](../../src/test/actor.ts). It defaults to a signed-in admin, so happy-path tests need no setup, and `setActor({ role: "user" })` / `setActor({ signedIn: false })` drives the rejection cases. The safe-action mock registers its own `beforeEach(resetActor)`, so an actor never leaks into the next test.

[`src/features/action-clients.test.ts`](../../src/features/action-clients.test.ts) backstops the guards themselves: it reads every `src/features/*/actions/*.ts` and asserts which client the file mounts on against an explicit table, so mounting an admin action on the public `actionClient` fails the suite.

### The redirect service's own suite

`services/redirect/` is a standalone package (see [`docs/domain/tracked-links.md`](../domain/tracked-links.md)), so it carries its own Vitest config and is run from inside that directory - `pnpm test` at the root does not see it, and neither does the root `tsconfig.json`, which excludes `services`.

The service takes its Mongo lookup as an argument, so the suite exercises the real Hono app through `app.request()` with a `Map`-backed fake and never needs a live database. The invariant worth protecting there is not the happy-path 302 but that *every* response path stays cookie-free and script-free, so the assertion is applied to the whole route table (redirect, 404, `/health`, `/favicon.ico`, `/robots.txt`) rather than to the redirect alone.

### Property and model tests

fast-check is a dev dependency of the root package and of `services/redirect/`. Property suites are named `*.property.test.ts` and sit next to the code they cover. `src/features/campaigns/lifecycle.model.test.ts` is the one stateful model test. It runs random command sequences (activate, approve, unapprove, pay, void, archive, unarchive, cancel, release with a Stripe outcome, invoice voided or marked uncollectible in Stripe, transfer fully reversed in Stripe, issue replacement invoice, complete check) against a small in-memory app built on the real pure functions, and compares each step with a plain spec of the rules in [`docs/domain/campaigns.md`](../domain/campaigns.md) and [`docs/domain/billing.md`](../domain/billing.md). Rules with no pure function (the void and cancel guards, adopting a transfer from an earlier attempt) are modelled from those docs, so a change to them needs a change to the model too.

[`tests/integration/models/payouts-and-invoices.model.integration.test.ts`](../../tests/integration/models/payouts-and-invoices.model.integration.test.ts) is the model test on the integration tier. Its commands call the real admin actions and webhook routes against the database and the fake Stripe: release (with and without the unpaid override), two overlapping releases, bulk release, pay, void in the app or in Stripe, cancel, activate, two activations at once, a line item edit (also while the activation runs), a dashboard finalize of the draft, delete, issue replacement invoice, a transfer whose database write was lost, refunds, credit notes, transfer reversals, a redelivery of any earlier event, a 500 on the next transfer, and a short or topped-up balance. After each step it compares a plain model written from `billing.md` and `campaigns.md` with the rows and the Stripe records: campaign and invoice status, every invoice row mirrors Stripe, at most one live invoice that bills the line items and the fee, one payout per line item, one transfer per released payout at its amount, tied to the paid charge or not, one self-billed invoice per issued payout, the stored line item amounts, the refund, credit and reversal totals, the refusal count and the idempotency key. Each law family (all commands, releases, activation, deletion, webhook order) is its own property, so a finding lands as a named `it.fails`. A race that a random sequence would hit only by chance runs as a fixed sequence instead, with the racing calls held at a Stripe request. It imports no rule from `src/`. Each run wipes the database and the fake itself, because `beforeEach` does not run between fast-check runs. It keeps `numRuns` at 30 so the integration tests stay short. Raise it when you change a payout or invoice rule: an agent runs `pnpm test:ci integration --runs 200 tests/integration/models`, a person sets `MODEL_RUNS=200` locally. The value lasts for that run only, so the test needs no edit.

Rules for these suites:

- They run offline inside `pnpm test`, with `numRuns` between 100 and 300 per property, so the whole set stays at a few seconds.
- Test the domain a rule really covers. The comparator suite feeds only the inputs the table can produce, and a gap found outside that domain is a named `it.fails`, not a silent filter.
- A property that finds a real bug is not fixed in the test commit. Mark it `it.fails` with the counterexample in the name, and open an issue. Vitest then flags the test when someone fixes the bug, so the marker gets removed.

To replay a failure, copy `seed` and `path` from the fast-check report into the `fc.assert` options of that property:

```ts
fc.assert(property, { seed: 1809259779, path: "41:0:1", endOnFailure: true });
```

`path` jumps straight to the shrunk counterexample. Drop both once the bug is fixed. To pin one input for ever, add it as `examples: [[...]]` in the same options.

### Page state tests

A `*.states.test.tsx` calls a page's real async function with its data loaders mocked, once for every state the lifecycle in `docs/domain/` can reach, and renders each with `renderToString`. Write one for a page that derives what it shows from many facts: its lock, blockers or availability live in the page and only a full render runs them. A page with few states, or one that only shows a pure function's result, gets no state test; test the function. Each test runs `checkStates` from [`src/test/page-states.tsx`](../../src/test/page-states.tsx), and lists the server refusal of each action the page offers: a page never offers an action that its server action refuses in that state. Take the refusal from the guard the action uses (`isCampaignLocked`, `canUnapprove`, `releaseBlockers`). A known bug is an `it.fails` named with its issue. `pnpm shots:states [page]` screenshots every distinct state into `.screenshots/states/` for proof in an issue or a pull request; `pnpm test` never takes screenshots.

### Type tests

A `*.types.test.ts` next to the code asserts with Vitest's `expectTypeOf` what a type accepts and what it refuses. [`src/lib/money.types.test.ts`](../../src/lib/money.types.test.ts) pins that a plain `number` or a `Major` is not `Cents`. `pnpm typecheck` checks these files; at run time they assert nothing. Write one with each branded type or overload, and assert both sides: the right value fits and the wrong one does not.

## Integration tests

**Config:** [`vitest.integration.config.ts`](../../vitest.integration.config.ts). Tests live in `tests/integration/` and end in `.integration.test.ts`, so the unit run never sees them. The `e2e` shards in CI run them on pull requests, a fifth each, and the `integration` job in the merge queue, half each, under `gate` (see above).

Each test calls the real server actions, database code and webhook route handlers. Nothing in `src/` is mocked:

- [`global-setup.ts`](../../tests/integration/global-setup.ts) starts one in-memory MongoDB replica set on a free port, runs `prisma db push` into a template database and creates the two partial payout indexes, as the e2e sandbox does.
- [`setup.ts`](../../tests/integration/setup.ts) gives each test file its own clone of the template and its own fake Stripe ([`tests/fakes/`](../../tests/fakes)) on a free port, reached through `STRIPE_API_BASE_URL`. Before each test it empties the database, resets the fake and seeds the admin and the platform organization. It mocks only `next/headers`, `next/cache` and `after` from `next/server`, which need a Next.js request. Its `after` ([`after-reply.ts`](../../tests/integration/after-reply.ts)) starts the work without waiting for it. `deliverWebhook` waits for that work, as a server would finish it; `replyToWebhook` returns at the reply, so a test can see the state Stripe's reply leaves before the work runs.
- `headers()` carries a real Better Auth session for the role of the actor in [`src/test/actor.ts`](../../src/test/actor.ts), so the real guards in `src/lib/safe-action.ts` decide. `setActor({ role: "user" })` signs in a non-admin, `setActor({ signedIn: false })` sends no session. `signInAsMember(organizationId)` from [`members.ts`](../../tests/integration/members.ts) seeds a member with a password and signs them in, for brand and creator actions, until the next `setActor`. `captureLogs()` from [`logs.ts`](../../tests/integration/logs.ts) records what the app logs, to assert no personal data lands there.
- Seed with [`tests/helpers/seed.ts`](../../tests/helpers/seed.ts), the same seeds the e2e suite uses. Pass them `fake.client` from [`tests/integration/stripe.ts`](../../tests/integration/stripe.ts). Read the recorded Stripe traffic and records in process through `fake.services`.
- Deliver a webhook by calling the route's `POST` with a signed `Request` (`deliverWebhook` in [`tests/integration/payouts/scenario.ts`](../../tests/integration/payouts/scenario.ts)).

A money invariant gets a `describe` named `invariant: <the rule>`, so a reader finds each rule's proof by name. Assert outcomes: the rows in the database, the requests Stripe received and the records it holds, never which functions were called.

## Golden tests

A golden is a committed file that holds an output other people or systems depend on. The test renders the output, makes ids, keys and times stable, and compares it with the file. A change to the output fails the run, and the diff shows what changed. Goldens live in [`tests/integration/golden/goldens/`](../../tests/integration/golden/goldens), one file per output, and the tests in [`tests/integration/golden/`](../../tests/integration/golden) run on the integration tier.

Goldens exist only for outputs that are contracts:

| Golden | Test |
| --- | --- |
| `api-*.json`: the OpenAPI document and the response of each public API endpoint for a seeded released payout | `public-api.integration.test.ts` |
| `email-*.html`, `.json`: each email as Better Auth sends it: its HTML, and its recipient, subject, reply-to and plain text (`null` when the app sends none) | `emails.integration.test.ts` |
| `self-billed-invoice-*.json`: the self-billed invoice document per VAT treatment (`none`, `nl_vat`, `reverse_charge`), as the requests and the invoice Stripe holds | `self-billed-invoices.integration.test.ts` |
| `stripe-*.json`: every request that releasing a payout, issuing the campaign invoice and voiding it send to the fake Stripe, with the idempotency key and the `Stripe-Account` header | `stripe-requests.integration.test.ts` |

Never snapshot a component tree or page markup. Never put real data in a golden: seed with the helpers in `tests/helpers/seed.ts` and name seeded records plainly.

[`golden.ts`](../../tests/integration/golden/golden.ts) makes an output stable. Stripe ids, Mongo ids, invoice numbers and the random suffix of seeded names become placeholders such as `<cus-1>` and `<id-2>`, numbered by first appearance, so a golden still shows which request used which id. Times become `<time>`, and random SDK idempotency keys become `stripe-node-retry-<uuid>`. Fix any other value that changes between runs in the test, not by loosening the check: pin the clock with `vi.useFakeTimers({ toFake: ["Date"] })`, or add the pattern to `golden.ts`.

CI never writes a golden. With `CI=true`, Vitest fails on a missing golden and on a changed one, and does not write either. Locally a missing golden is written on the first run and a changed one fails. The one exception is an agent run started by hand: `pnpm test:ci integration -u <path>` starts `agent-checks.yaml` with `update_goldens`, which passes `-u` to Vitest. [`agent-checks.test.ts`](../../scripts/agent-checks.test.ts) pins that no other workflow does.

To change a golden on purpose:

1. Change the code and run `pnpm test:integration tests/integration/golden` (an agent: `pnpm test:ci integration tests/integration/golden`). The failure shows the diff.
2. Read the diff. When every line is intended, run `pnpm test:integration tests/integration/golden -u`. An agent instead pushes, runs `pnpm test:ci integration -u tests/integration/golden`, and finds the rewritten files in `tests/integration/golden/goldens/`. The run commits and pushes nothing; the agent reads `git diff`, then commits.
3. Commit the golden files with the change. The PR diff of a golden is the review of the new contract. For a change to how money moves, also update the file in `docs/domain/`.

## Mutation testing

Stryker changes the source in small ways, one mutant at a time, and runs the Vitest tests that cover it. A mutant that no test fails on is a bug the suite would miss. It runs the unit and the integration tests ([`vitest.mutation.config.ts`](../../vitest.mutation.config.ts)), not the Playwright suite.

Mutation testing runs only in CI. `pnpm test:mutation` refuses to run anywhere else and prints the `gh workflow run` command below, because several local runs at once overloaded the machine and a killed run left instrumented files in the worktree. A dry run of all tests comes first. Stryker stops it after 5 minutes by default, and for the invoices and campaigns sets it takes 4 to 5 minutes, so [`stryker.config.json`](../../stryker.config.json) sets `dryRunTimeoutMinutes` to 20. Each run keeps an incremental file, so a second run reruns only the mutants whose code or tests changed.

### Run it in CI

The repository is public, so the runners cost nothing.

```bash
gh workflow run mutation.yaml --ref main -f path="src/features/payouts src/lib/money.ts"
gh run view <run-id> --log   # or the run summary page
```

[`mutation.yaml`](../../.github/workflows/mutation.yaml) has three kinds of job:

- `plan` expands `path` (or the default set) into one shard per module. `since` keeps only the files that changed against that ref.
- `shard` runs one module per job, in parallel, with MongoDB and the fake Stripe, as the integration tests do. It starts from the incremental file of the last successful run on `main`.
- `report` merges the shard reports. The run summary and the `mutation-report` artifact hold one score per file, and one per module for each module that the run covered whole. A module is never split between shards, so its score is the same as in one run.

The workflow runs on `main` only, weekly and by hand. On any other branch it does nothing. It is a report, not proof: it never runs on pull requests or in the merge queue, no check depends on its score, and no pull request waits for it. A new survivor that touches a money invariant becomes an issue. The weekly run on `main` uses the default set. Its artifacts `mutation-<module>` hold the incremental files that the next run starts from. They are artifacts and not a cache, because [`ci-caches.test.ts`](../../src/ci-caches.test.ts) forbids new caches.

The score is the share of mutants a test detected. [`tests/mutation/baseline.json`](../../tests/mutation/baseline.json) holds it per module and per file, and each run prints the current score next to it. [`tests/mutation/survivors.txt`](../../tests/mutation/survivors.txt) lists the undetected mutants, and [`tests/mutation/invariants.md`](../../tests/mutation/invariants.md) the ones that touch a money invariant. The baseline and the survivors list change by hand: copy them from a default-set run of the workflow on `main`. Property tests draw random inputs, so a mutant on a boundary can flip between runs.

To read a surviving mutant, download the `mutation-report` artifact of the run (`gh run download <run-id> -n mutation-report`), open `survivors.txt` for the list, and find each mutant in its file:

- `Survived`: tests ran the code and still passed. Ask which behavior the change breaks, and assert that behavior.
- `NoCoverage`: no test ran the code.
- The change cannot alter any result (a log field, a redundant `?.`): leave it. Do not add a test that only pins the implementation.

## End-to-end tests (Playwright)

**Config:** [`playwright.config.ts`](../../playwright.config.ts). `pnpm test:e2e` (`pnpm test:ci e2e` for an agent) needs no local MongoDB, no Stripe account and no env file.

### Layout

| Path               | Purpose                                                            |
| ------------------ | ------------------------------------------------------------------ |
| `tests/setup/`     | Sandbox provisioning: env, server bootstrap, admin seed            |
| `tests/fixtures.ts`| The `test`/`expect` every browser spec imports (worker-scoped login, auto `stripe` fixture) |
| `tests/helpers/`   | Spec-side utilities: login, Prisma handle, seeding, UI recipes, webhook delivery |
| `tests/e2e/`       | Browser specs (`browser` project, Desktop Chrome)                  |
| `tests/api/`       | HTTP-level specs via Playwright's `request` fixture (`api` project, no browser) |
| `tests/fakes/`     | Fake external services (Stripe), served on the fake-services port  |

### Sandbox architecture

[`tests/setup/sandbox.ts`](../../tests/setup/sandbox.ts) is the single source of truth for the sandbox: ports, database URL, admin credentials, and the dummy env the app boots with. Both the Playwright process and the web-server wrapper import it, which is why the ports are derived rather than random: the connection string must be derivable in both processes without passing state between them.

The main checkout and CI use the fixed ports below. A linked git worktree (where `.git` is a file) gets its own block of 20 ports, picked from a hash of its path. The block starts at a multiple of 20 between 20000 and 33980, below the macOS ephemeral range. b2b-portal uses 34000 to 47980, so a worktree of each never shares a block. The e2e suite uses block+0 to block+3, in the order of the table, and block+4 to block+9 and block+14 to block+19 for the apps and services of its workers. The sandbox uses block+11 to block+13. An `E2E_*` variable still overrides a port.

| Port (main checkout) | What                                        | Override        |
| -------------------- | ------------------------------------------- | --------------- |
| 27031 | In-memory MongoDB (not 27017, so a local `mongod` is never touched) | `E2E_MONGO_PORT` |
| 3110  | Proxy to the app of each worker             | `E2E_APP_PORT`  |
| 3112  | Fake external services (Stripe) of worker 0 | `E2E_FAKE_PORT` |
| 3114  | Redirect service (`services/redirect`) of worker 0 | `E2E_SHORT_LINK_PORT` |
| 3120 to 3129 | The app of each worker, and the fakes and redirect service of workers 1 to 3 | |

Playwright's `webServer.command` runs [`tests/setup/server.ts`](../../tests/setup/server.ts), which provisions everything in strict order:

1. Boot an in-memory **MongoDB single-node replica set** (`mongodb-memory-server`, replica set `rs0`). A replica set is required because Prisma's MongoDB connector uses transactions.
2. Into worker 0's database `eggflame_e2e`: `prisma db push --skip-generate`, the two payout indexes the schema cannot express, and the admin from [`tests/setup/seed-admin.ts`](../../tests/setup/seed-admin.ts) (`admin@eggflame.com` / `HelloWorld123!`, plus the Eggflame organization and `Platform` row, marked `emailVerified` because sign-in enforces verification).
3. Clone that database with its indexes into `eggflame_e2e_1` and up, one per worker.
4. Per worker, start a fake Stripe and the **redirect service** on that worker's database. The redirect service is a standalone package with its own lockfile, so the wrapper runs `pnpm install --frozen-lockfile` inside `services/redirect` first; it runs against the real database rather than faked, because the thing under test is that a slug minted by the app resolves.
5. `next build` once through [`tests/setup/build.ts`](../../tests/setup/build.ts), then one `next start` per worker. The build skips the TypeScript pass (`SKIP_BUILD_TYPECHECK`), because `pnpm typecheck` is the gate for types. With `E2E_APP_IMAGE` set, as in CI, it runs one container of that Docker image per worker on the host network instead.
6. Start the proxy ([`tests/setup/proxy.ts`](../../tests/setup/proxy.ts)) on port 3110.

There is **no `globalSetup`**: Playwright starts and awaits `webServer` before global setup runs, and the app needs its database to boot, so the wrapper owns the whole sandbox. `reuseExistingServer` is on outside CI, so a warm sandbox is reused across runs; the webServer timeout is generous (10 minutes) to cover the first MongoDB binary download plus a cold `next build`.

**One stack per worker:** `fullyParallel` is on, and `E2E_WORKERS` (default 4) sets the worker count; `--workers` does not start more stacks. `NEXT_PUBLIC_APP_URL` is inlined at build time, so every worker's app shares one public origin. Playwright sends the `x-e2e-worker` header from every context, and the proxy routes on it; a request without it fails with 421. A context you create with `browser.newContext()` does not read the config's `use`, so pass it `CONTEXT_OPTIONS`, and a raw `fetch` to the app sends `WORKER_HEADERS`. `tests/e2e/worker-isolation.spec.ts` proves each route reaches its own worker.

### No external services

Everything runs with dummy secrets from `sandboxEnv`:

- **Stripe:** `STRIPE_API_BASE_URL` points the real Stripe SDK at the fake-services port (3112). `src/lib/stripe.ts` applies the override as SDK `host`/`port`/`protocol` options and guards production by **key prefix, not `NODE_ENV`**: the sandbox runs a real `next build` + `next start`, both of which force `NODE_ENV=production`, so the only reliable tripwire is refusing the override when `STRIPE_API_KEY` starts with `sk_live_`. `tests/setup/server.ts` starts the fake before the app, so the override is live for every request the app ever makes.
- **Email:** all `SCW_*` variables stay unset, so `src/lib/email.ts` falls back to the logger provider and no mail leaves the machine.
- **Rate limiting:** Better Auth's limiter is **off** in the sandbox (`DISABLE_RATE_LIMIT=true` in [`tests/setup/sandbox.ts`](../../tests/setup/sandbox.ts)). Specs sign in and verify magic links many times per minute from one IP, which trips the 5-per-minute rule for `/magic-link/verify`.

### Fixtures

Browser specs import `test` / `expect` from [`tests/fixtures.ts`](../../tests/fixtures.ts), never from `@playwright/test` directly. It provides:

- **`adminCookies`, worker-scoped.** Sign-in happens once per worker and the cookies are applied to every browser context, so specs skip the sign-in flow.
- **`stripe`, an auto fixture.** Every test gets a `FakeStripeClient` and the fake's recorded traffic *and* armed faults are cleared before the test body runs. That is why specs can assert on `lastRequest` / `requestCount` without filtering by payload, and why an unconsumed fault cannot leak into the next test. It is `clearTraffic()`, not `reset()`: seeded Stripe records survive the whole run, matching the shared database.

### Spec-side helpers

- [`tests/helpers/auth.ts`](../../tests/helpers/auth.ts): `signInAsAdmin()` logs in over plain HTTP against `/api/auth/sign-in/email` and returns the session cookies; nothing from `@/lib/auth` is imported into the Playwright process. Because the app is a production build, the cookie is `__Secure-`-prefixed; Chromium treats `127.0.0.1` as trustworthy, so Secure cookies still flow over http. `applySessionCookies()` installs them on a browser context, `cookieHeader()` serializes them for `request`-fixture specs.
- [`tests/helpers/db.ts`](../../tests/helpers/db.ts): a dedicated `PrismaClient` pointed at the sandbox `DATABASE_URL`. Specs seed and inspect data through this client instead of `@/lib/prisma`, which would drag the app's env-parsing side effects into the Playwright process.
- [`tests/helpers/seed.ts`](../../tests/helpers/seed.ts): **all** database seeding. `uniqueSuffix()` for collision-free names, `seedBrand` / `seedCreator` / `seedCreatorWithVerifiedConnect` / `seedCampaign` for building blocks, and two composites worth reaching for before hand-rolling anything: `seedBillableCampaign()` (a *draft* campaign whose brand has a Stripe customer and whose creator is verified on Connect, the exact precondition `activateCampaign` demands, so specs drive activation through the UI and keep it under test) and `seedPayoutScenario()` (a pending payout on an active campaign with its brand invoice, written straight to the DB; `activatedAt` is always set because no production path can produce an active campaign without it).
- [`tests/helpers/ui.ts`](../../tests/helpers/ui.ts): the selector conventions below, as functions.
- [`tests/helpers/webhooks.ts`](../../tests/helpers/webhooks.ts): Stripe webhook delivery. The sandbox owns both signing secrets, so a spec signs a payload itself and posts it exactly as Stripe would: no tunnel, and delivery semantics (duplicates, replays, tampered or missing signatures, expired timestamps) become plain arguments. `stripeEvent()` + `deliverPlatformWebhook()` for classic v1 events on `/api/stripe/webhook`; `connectAccountNotification()` + `deliverConnectWebhook()` for v2 thin notifications on `/api/stripe/webhook/connect`, where the handler re-fetches the account from the fake, so the notification only names it.

## Conventions for new tests

- **Uniqueness over cleanup.** The database lives for the whole run and specs share it. Seed rows with unique identifiers (slugs, emails) per spec instead of truncating between tests; assertions should scope to what the spec created.
- **No time mocking in e2e.** Fake timers stop at the unit layer. When a spec needs "an invoice from last month", backdate the row through the test-side Prisma client rather than bending the app's clock.
- **Tests never hit external services.** Unit tests mock the `src/lib` seam; e2e specs go through the fakes on port 3112. If a new integration is added, it gets a fake or a logger fallback before it gets a spec.

### Selector conventions (browser specs)

Hard-won rules from flake-hunting. [`tests/helpers/ui.ts`](../../tests/helpers/ui.ts) already encodes them, so reach for it before writing a raw locator, and add to it rather than re-deriving a convention per spec file.

- **Plain `page.goto` and `page.reload` wait for hydration.** On a cold page Playwright can outrace hydration: values land in the server-rendered DOM, then React mounts and replaces them with empty client state. The `page` fixture in [`tests/fixtures.ts`](../../tests/fixtures.ts) wraps both to call `waitForHydration(page)`, which waits for React's `__reactFiber$` property on `<html>` and then for the streaming placeholder nodes to go. Call `waitForHydration(page)` by hand only after a client-side navigation that remounts the page. Do not wrap interactions in retry loops (`toPass`) to absorb the race: retries repeat side effects.
- **Scope page-content assertions to `getByRole("main")`.** During hydration the page briefly contains two copies of its content: the server-rendered copy (later removed, and living outside `<main>`) and the client copy. An unscoped `getByText` can resolve to 2 elements and trip strict mode depending on timing. `statusBadge(page)` is the `EntityHeader` status badge scoped this way.
- **`tabPanel(page, tab)` for anything inside a tab.** Radix ids differ between the server pass (`radix-_R_..._`) and the client pass (`radix-_r_..._`), and CSS id matching is case-sensitive, so matching the lowercase prefix both scopes to the requested tab and waits for the client component to mount.
- **`expectToast(page, text)` for success/error toasts.** Sonner portals each toast as `[data-sonner-toast]`; scoping to it is what lets a spec assert "Campaign activated" without colliding with the activity feed entry of the same name.
- **`clickAndAwaitServerAction(page, trigger)` for a second save on the same page.** A toast from the first save stays on screen for seconds, so `expectToast` passes at once and a database read can run before the second save lands. This helper waits for the server action response, so read the database after it.
- **`confirm(page, { trigger, title, confirm })` for destructive actions**, which runs the trigger → alertdialog → confirm dance in one call.
- **`selectComboboxOption(page, placeholder, query, optionName)` for comboboxes.** The listbox is portalled out of any scope, so only the input honours it. Anchor the option pattern: `/United States/` matches three countries, `/United States \(US\)/` matches one.
- **Blur before asserting submit state.** Edit forms validate `onBlur` and gate the submit button on `isValid`. Playwright's `fill()` never blurs, so call `.blur()` on the last filled input before expecting the submit button to be enabled.
- **The fake keeps idempotency keys on every POST of transfers, invoices, invoice items, customers, tax ids and v2 accounts.** As on Stripe, the same key and parameters replay the first outcome with `idempotent-replayed: true`, a `balance_insufficient` refusal included, and the same key with other parameters is an `idempotency_error`. A v2 account create keeps only a success, because the v2 API runs a failed request again. A transfer that fails parameter validation and an injected fault keep nothing. Recorded requests carry `idempotencyKey`, so a spec can assert the key.
- **Injected Stripe faults are consumed one per SDK call.** The fake replies with `stripe-should-retry: false`, so the SDK does not retry an injected failure, and `failNext(route, { times: n })` arms exactly `n` failing calls. By default an injected failure is not stored under the idempotency key, like a failure before Stripe starts executing. `storedUnderKey: true` stores it, so the same key replays it with `idempotent-replayed: true`, as Stripe does with a 5xx. `afterExecution: true` runs the request first, so its effect exists behind the failure. `expireIdempotencyKey(key)` makes the fake forget a key, as Stripe does after 24 hours.

## Sandbox

The sandbox is a long-lived copy of the app for people and agents who want to look at a change. It uses the same fixture layer as the e2e suite: the env module, the fakes and the seed helpers under `tests/`. The code lives in [`tests/sandbox/`](../../tests/sandbox).

```bash
pnpm sandbox shots <route>... [--persona admin|brand|creator] [--out <dir>] [--record] [--stop]
pnpm sandbox flow <file> [--persona admin|brand|creator] [--phone] [--dark] [--out <dir>]
pnpm sandbox open <route> [--persona <name>] # open a route in agent-browser, print the snapshot
pnpm sandbox reset [scenario] # empty the database, seed the scenario (default: default)
pnpm sandbox start [--dev] [--keys] # boot it, or print demo.json if it already runs
pnpm sandbox stop             # stop everything and remove demo.json
pnpm sandbox status           # print demo.json, or "not running" with exit 1
```

`start` spawns one detached daemon. It runs the fake services, the redirect service and the app, and uses the machine's shared MongoDB (below). The app, the database and the redirect service boot at the same time. The daemon pid is in `.sandbox/daemon.pid`, its mode and build state in `.sandbox/daemon.json`, and its output in `.sandbox/sandbox.log`.

By default the app is a production build: `next build` into `.sandbox/next`, then `next start`. Several worktrees run sandboxes at once, and `next dev` keeps compiling and holds over 1 GB per sandbox, while `next start` needs about 350 MB after one build of about 20 seconds. The build has its own `distDir` (`NEXT_DIST_DIR` in `next.config.ts`), because `next build` for the e2e suite writes `.next` with other ports inlined. `tsconfig.json` lists the type globs of that `distDir`, or every build rewrites it.

`start`, `open`, `shots` and `flow` rebuild when the code changed. [`tests/sandbox/fingerprint.ts`](../../tests/sandbox/fingerprint.ts) hashes the working tree (tracked and untracked files, without docs, tests and Markdown). A rebuild restarts only the app, so the database and its seeded ids stay.

The sandbox and the e2e suite share production builds across worktrees through a store in `~/.cache/eggflame-builds` ([`tests/setup/build-cache.ts`](../../tests/setup/build-cache.ts)). A build is stored under a key from everything that changes its output: the source fingerprint, the dist dir, the build env, the `.env*` files, the generated Prisma client, the installed packages and the Node version. Every worktree builds with the same env, with `NEXT_PUBLIC_APP_URL` set to a placeholder origin. A worktree that finds its key copies the build (a copy-on-write clone on APFS) and writes its own origin and path into the few files that hold them. The least recently used builds go when the store passes 3000 MB. `BUILD_CACHE_DIR` and `BUILD_CACHE_MAX_MB` change the place and the limit; CI does not use the store.

`start --dev` runs `next dev` instead, so file changes hot reload. Use it when a person watches a page while you edit. A running build sandbox restarts in dev mode, and reseeds its database.

`start --keys` adds the values in `.env.local`, for example a Stripe test key, so the sandbox talks to real Stripe test mode instead of the fake. The sandbox keeps its own database, port and origin, whatever `.env.local` sets for them, because seeding and stopping empty that database. It refuses a live Stripe key. The other commands keep the running sandbox's keys; a plain `start` restarts it without them. Data seeded in the fake Stripe has no match in real Stripe.

The sandbox stops itself after 5 minutes without use: no sandbox command and no `next dev` output. Set `SANDBOX_IDLE_MINUTES` to change that. `shots --stop` stops it after the screenshots.

`shots` writes a full-page PNG per route, size (desktop 1440x900, phone 375x667) and theme (light, dark), named `<route>--<size>--<theme>.png`, into `.sandbox/shots/<time>/` unless `--out` names a folder. It waits until each page is ready. It exits with 1 and names the element when a page or a scroll container scrolls sideways. `--record` adds a scroll-through `.webm` per route and size.

For a click-through, write a file in the git-ignored `.sandbox/flows/` that default-exports `async ({ page, shot }) => {}`, and run it with `pnpm sandbox flow <file>`. [`tests/sandbox/flow.ts`](../../tests/sandbox/flow.ts) gives it a logged-in Playwright page, a `shot(label)` function and one `.webm` of the run, in `.sandbox/flows-out/<name>/`. The `sandbox` skill has an example.

`open` needs the external `agent-browser` CLI. It signs in as the persona, opens the route, waits until the page is ready and prints the snapshot. It uses one browser session per sandbox.

A sandbox in the main checkout uses the e2e ports plus 100 for the app, the fake services and the redirect service. A linked worktree uses block+11 to block+13 of its own block, so two worktrees run at the same time with no setup.

All sandboxes on a machine share one in-memory MongoDB replica set on port 19027, below the first port block. Each sandbox has its own database, `eggflame_sandbox_<hash of the worktree path>`, so `reset` and seeding touch only that sandbox. The MongoDB runs as its own detached process ([`tests/sandbox/mongo-daemon.ts`](../../tests/sandbox/mongo-daemon.ts)), started by the first sandbox that needs it, so stopping any sandbox leaves it for the others. Each running sandbox holds a lease file in `~/.cache/eggflame-sandbox-mongo/leases/` named after its pid. A lease of a dead pid does not count. The MongoDB stops after 5 minutes with no live lease (`SANDBOX_MONGO_IDLE_MINUTES`). A sandbox drops its database when it stops. [`tests/sandbox/shared-mongo.ts`](../../tests/sandbox/shared-mongo.ts) holds the lease and start logic.

| Port (main checkout) | What                         |
| -------------------- | ---------------------------- |
| 19027                | Shared MongoDB (every sandbox) |
| 3210                 | App                          |
| 3212                 | Fake external services       |
| 3214                 | Redirect service             |

In a worktree the order is block+11 app, block+12 fake services and block+13 redirect service. The `SANDBOX_MONGO_PORT`, `SANDBOX_APP_PORT`, `SANDBOX_FAKE_PORT` and `SANDBOX_SHORT_LINK_PORT` variables still override a port.

The URLs use `127.0.0.1`, the same host the e2e fixtures sign in on. `next dev` blocks its dev resources for any host but `localhost`, so the sandbox sets `SANDBOX_DEV_ORIGIN=127.0.0.1` and `next.config.ts` passes it to `allowedDevOrigins`. Without it the page never hydrates. The e2e production build never sets it.

Read `.sandbox/demo.json` before you verify. It holds the URLs, the scenario name, the `admin`, `brand` and `creator` personas (email, password, session cookie and landing page) and the `seeded` ids of the brand, creator and campaign. `reset` rewrites it, because the session cookie changes.

The `default` scenario in [`tests/sandbox/scenarios.ts`](../../tests/sandbox/scenarios.ts) seeds:

- the admin `admin@eggflame.com` / `HelloWorld123!`, persona `admin`
- the brand owner `maya@vectorbase.dev` of Vectorbase, persona `brand`, who lands on `/brand`
- the creator `noa@creator.test` (Noa Fischer), persona `creator`, who lands on `/creator`, with work for the brand "Northwind Labs"
- the brand "Acme Brand" with a fake Stripe customer
- the creator "Sandbox Creator", verified on Connect
- the active campaign "Acme Launch" that links them, with an open brand invoice and a pending payout

Add a scenario only when a verification needs a starting state that `default` does not give. If it needs a seed that does not exist, add the seed to `tests/helpers` so the e2e suite can use it too.

## Stripe contract tests

The fake Stripe server and the unit mocks encode what we believe Stripe does. These tests check that belief against a real Stripe sandbox. They are slow, they need a key, and they are **not** part of `pnpm test`, `pnpm verify` or the pull request checks.

[`stripe-contract.yaml`](../../.github/workflows/stripe-contract.yaml) runs them every Tuesday on `main`, and by hand with `gh workflow run stripe-contract.yaml --ref main`. Its job uses the `stripe-contract` environment, which only `main` can use, so a pull request never gets the key. The key in that environment, `STRIPE_CONTRACT_SECRET_KEY`, belongs to a throwaway sandbox that neither the devserver nor production uses. A failed run opens the issue "Stripe contract tests failed", or comments on it while it is open. `-f force_failure=true` fails the run before the tests, to prove that path.

Run them yourself when you change the fake or the Stripe calls:

```bash
STRIPE_CONTRACT_SECRET_KEY=sk_test_... pnpm test:contract
```

The key can also live in `.env`. Config: [`vitest.contract.config.ts`](../../vitest.contract.config.ts). Tests: `tests/contract/*.contract.test.ts`. Helpers: `tests/contract/helpers/`.

### Guard

[`tests/contract/guard.ts`](../../tests/contract/guard.ts), called by [`tests/contract/run.ts`](../../tests/contract/run.ts) (the `pnpm test:contract` entry), stops the run before any test starts when the key is missing, does not start with `sk_test_`, or equals `STRIPE_SECRET_KEY` or `STRIPE_API_KEY`. The harness never reads those two variables for calls. Use a **dedicated sandbox**, not the account the dev app uses.

The Stripe account needs Connect enabled with Custom connected accounts in test mode. Some tests need a platform whose default currency is not GBP, and they skip with a message when it is.

### What a test does

- It builds its own fixtures. Tests do not share Stripe objects.
- Every object it can tag carries `metadata.contract_run = <runId>`. The run id is a timestamp plus a random suffix, printed at the start.
- It logs the Stripe object ids it creates with `console.info`, so a run leaves evidence.
- Cleanup runs in `afterAll`: draft invoices are deleted, open ones are voided, customers are deleted, tax rates are archived, connected accounts are deleted. A failed cleanup step logs a warning and does not fail the run. Paid invoices and charges stay in the sandbox.
- Money moves only in the sandbox. Tests top up the platform balance with `pm_card_bypassPending`.

### What is covered

| File | Invariant |
|---|---|
| `auto-advance.contract.test.ts` | A draft with `auto_advance: false` has no `automatically_finalizes_at`. With `true` it has one ([billing.md](../domain/billing.md)). |
| `transfer-source-transaction.contract.test.ts` | A transfer with `source_transaction` above the charge is refused. The same amount without it succeeds. |
| `account-idempotency.contract.test.ts` | A v2 account create replays the same account for the same key and parameters, and refuses the key with other parameters (#1065). |
| `transfer-idempotency.contract.test.ts` | A refused transfer replays on the same key (`idempotent-replayed`). Other parameters on that key give `idempotency_error`. |
| `transfer-retry.contract.test.ts` | `findTransferForPayout` finds a transfer by `metadata.payout_id` and ignores other payouts. A transfer to a missing destination is a deterministic refusal, and a retry on a new key to the right destination succeeds (#568). |
| `pending-invoice-items.contract.test.ts` | `pending_invoice_items_behavior: "include"` sweeps every pending item of the customer (#570). An item created with `invoice` stays on that draft. |
| `converted-currency-settlement.contract.test.ts` | Splitting a converted GBP invoice with 21% tax gives creators the net share, not the VAT-inclusive received amount (#567). |
| `converted-currency-tax.contract.test.ts` | A GBP invoice with 21% exclusive tax settles the tax-inclusive total in the platform currency (#567). |
| `void-after-transfer.contract.test.ts` | Stripe voids an open invoice after a transfer from balance. The transfer stays and is not reversed, so the app must guard before it calls void (#572). |
| `test-clock.contract.test.ts` | Advancing a test clock two hours finalizes a one-off draft with `auto_advance: true` to `open`. |
| `activation.contract.test.ts` | A finalized invoice reads `open`, not `draft`, so the activation guard sees live status (#573). Voiding a just-finalized invoice leaves it `void`. |
| `differential.contract.test.ts` | Runs every scenario in `tests/fakes/differential/scenarios.ts` against the sandbox and the fake, and compares them. See [Differential tests](#differential-tests). |

### Differential tests

[`tests/fakes/differential/scenarios.ts`](../../tests/fakes/differential/scenarios.ts) holds Stripe scenarios that run unchanged against both the fake and the sandbox: tied transfers and the charge cap, a refusal and its key, a missing destination, an invoice from draft to void, `auto_advance`, a void after a transfer, pending items, a tied transfer after a partial reversal, and a second tied transfer on a converted charge. Fixtures that only one side can build (a connected account, a card charge, balance) go through a backend. Every compared step is the same SDK call. Each scenario picks the fields Stripe pins. `normalize` renames ids by order of first appearance, so no real id reaches a file.

- **Fake half, in `pnpm test`:** `tests/fakes/differential/differential.test.ts` runs the scenarios against the fake and compares them with [`stripe-results.json`](../../tests/fakes/differential/stripe-results.json). A difference names the scenario, the step and the field.
- **Real half, in `pnpm test:contract`:** `differential.contract.test.ts` compares the sandbox with the fake and with the file. `CONTRACT_RECORD=1 pnpm test:contract differential` writes the sandbox results to the file instead.
- The file's `source` says where its values come from. Until a recorded run replaces it, the values are derived from the contract tests above and `billing.md`, never from the fake's output. Each scenario's `source` names its origin.
- When the fake half fails, fix the fake, not the file. Change the file only from a recorded sandbox run.

### Verified Stripe behavior

First run on 2026-12-03 against an NL sandbox on API `2026-11-18.endive`:

- An NL platform cannot use the `recipient` service agreement for an NL connected account. The test account uses the full agreement with `card_payments` and `transfers`.
- A transfer over the card charge with `source_transaction` is refused with `StripeInvalidRequestError`, status 400, no `code`, and the message "Transfers using this transaction as a source must not exceed the source amount of €10.00." The same amount without `source_transaction` succeeds. When an earlier transfer already uses the charge, Stripe appends "(There is already a transfer using this source, amounting to €6.00.)". The app matches only the start of the message. The fake refuses the same way, counting earlier transfers tied to the same charge, net of their reversals. The suffix reads "There are already N transfers using this source, amounting to …" for two or more. A tied transfer in another currency than the charge's balance transaction is refused: "The currency of source_transaction's balance transaction (usd) must be the same as the transfer currency (eur)." The platform holds EUR and USD, so a GBP charge settles in EUR, and a USD charge does not convert. The differential run of 2026-12-09 recorded this.
- That refusal is stored under its idempotency key: the same request replays it with `idempotent-replayed: true`, and other parameters on the key get `idempotency_error`.
- `pm_card_bypassPending` on a PaymentIntent did not reach the available EUR balance. A charge with `source: "tok_bypassPending"` did.

### Test clocks

Verified on 2026-12-03 (`tests/contract/test-clock.contract.test.ts`): a test clock does advance a one-off invoice. A draft with `auto_advance: true` on a clock customer has `automatically_finalizes_at` one hour after creation. Advancing the clock two hours finalizes it to `open`. So a contract test can cover the one-hour draft finalization with a test clock instead of waiting. The 24-hour idempotency window is server time, not clock time, so a test clock does not cover it.

### When a test fails

Stripe changed, or our belief was wrong. Fix the belief where it lives: the matching fake in `tests/fakes/`, the unit mocks, and the domain doc. Then keep the contract test as the proof.
