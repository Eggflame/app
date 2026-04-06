# Plan: End-to-End Testing Framework

> Source PRD: `docs/prd/testing-framework.md`

## Architectural decisions

Durable decisions that apply across all phases:

- **Test runners**: Playwright for browser tests, Vitest for API-level tests
- **Database isolation**: `mongodb-memory-server` — single instance for entire run, seeded once in global setup, no wipe between files
- **Stripe mocking**: MSW intercepts all HTTP calls to `api.stripe.com` — the real Stripe SDK runs unmodified. Strict mode: unmocked endpoints throw immediately
- **Auth in tests**: Programmatic login via Better Auth API in global setup. Session cookies written to `.auth/*.json` (Playwright storageState) and `.auth/seed-data.json`
- **Test personas**: admin, creator-new, creator-onboarded, brand-new, brand-onboarded (5 total, already exist in current seed)
- **Test file conventions**: `*.e2e.test.ts` for Playwright, `*.api.test.ts` for Vitest. Organized under `tests/features/<feature>/` mirroring `src/features/`
- **Stripe endpoints to mock**: Accounts v2 (create, retrieve, update), Invoices (create, retrieve), Transfers (create, retrieve), Customers (create)
- **Environment**: `DISABLE_RATE_LIMIT=true`, `STRIPE_MOCK_URL` no longer needed (MSW intercepts at network level), `TEST_DATABASE_URL` from mongodb-memory-server

---

## Phase 1: MSW Stripe Mock + Global Setup Refactor

**User stories**: 8, 11, 12, 22

### What to build

Replace the `stripe-mock` binary with an MSW-based Stripe mock. Create MSW request handlers that return happy-path responses for every Stripe endpoint the app currently calls (Accounts v2, Invoices, Transfers, Customers). Wire MSW into the existing global setup so it starts before tests and stops after. Enable strict mode so any unmocked Stripe endpoint fails the test immediately.

Refactor `e2e/ci-run.ts` to remove the stripe-mock binary dependency and port-waiting logic. The Stripe SDK client already supports `STRIPE_MOCK_URL` — but with MSW intercepting at the network layer, this env var is no longer needed; MSW intercepts requests to `api.stripe.com` directly regardless of client config.

Existing Playwright e2e tests should pass with MSW replacing stripe-mock, proving the mock is faithful enough.

### Acceptance criteria

- [ ] MSW server starts in global setup with handlers for all Stripe endpoints used by the app
- [ ] Default handlers return realistic happy-path responses matching Stripe's v2 API shape
- [ ] Strict mode: requests to unmocked Stripe endpoints throw an error and fail the test
- [ ] `stripe-mock` binary is no longer launched or required
- [ ] All existing Playwright e2e tests pass with MSW as the Stripe mock
- [ ] No network calls leave the machine during a test run

---

## Phase 2: Vitest API Test Layer

**User stories**: 13, 14, 15

### What to build

Add a Vitest setup that shares the same test infrastructure (MSW Stripe mock, mongodb-memory-server, auth credentials). Create a Vitest `globalSetup` that either reuses or coordinates with the Playwright global setup so both runners share the same in-memory DB and MSW server.

Mock `next/headers` (`cookies()`, `headers()`) and `next/cache` (`revalidatePath`, `revalidateTag`) so server actions can run in Vitest without a Next.js server.

Write two proof-of-concept tests:
1. A Hono route handler test — import a route handler directly from `src/api/routes/`, construct a `Request` object with auth headers, call the handler, assert on the response
2. A server action test — import a server action from `src/features/*/actions/`, mock the session context via `next/headers`, call the action, assert on the result

Enable parallel execution for Vitest test files.

### Acceptance criteria

- [ ] Vitest setup connects to the same mongodb-memory-server instance with seeded data
- [ ] MSW Stripe mock is active during Vitest tests
- [ ] `next/headers` and `next/cache` are mocked — server actions can resolve `cookies()` and `headers()`
- [ ] At least one Hono route handler test passes (imports handler, sends request, asserts response)
- [ ] At least one server action test passes (imports action, mocks session, asserts result)
- [ ] Vitest runs test files in parallel

---

## Phase 3: Stripe Scenario Presets + Override API

**User stories**: 9, 10

### What to build

Add named scenario presets that configure MSW handlers for multi-step Stripe flows. Each preset is a function that returns an array of MSW handlers, which can be activated per-test via `server.use(...)`.

Initial presets:
- `connectOnboardingSuccess` — account creation → update → details_submitted=true
- `subscriptionActive` — customer creation → subscription creation → invoice paid
- `subscriptionPaymentFailed` — subscription creation → invoice payment_failed

Add a test helper (e.g., `useStripeScenario('connectOnboardingSuccess')`) that activates a preset's handlers and automatically resets them after the test.

Write tests that exercise each preset to validate they produce the expected Stripe state transitions.

### Acceptance criteria

- [ ] At least 3 named scenario presets exist and are importable
- [ ] Presets are composable — a test can activate multiple presets
- [ ] Per-test overrides work via `server.use(...)` and reset after the test
- [ ] A helper function simplifies activating/resetting presets
- [ ] At least one test per preset validates the scenario works end-to-end

---

## Phase 4: Test Restructuring + Full Migration

**User stories**: 1, 2, 3, 4, 5, 6, 7, 16, 17, 18, 19, 20, 21

### What to build

Restructure all tests from `e2e/` into `tests/features/` mirroring `src/features/`. Rewrite existing Playwright tests against the new framework (MSW, shared global setup, updated fixtures). Move Playwright config to point at `tests/` as the test directory.

Update the Playwright config:
- Test directory: `tests/features/`
- Projects per persona with `storageState`
- Screenshot on failure
- Single worker

Update Vitest config:
- Test pattern includes `tests/**/*.api.test.ts`

Add a unified `pnpm test` script that runs Vitest first (faster feedback), then Playwright. Remove the old `e2e/` directory, `e2e/ci-run.ts`, and stripe-mock references from `package.json` scripts.

Ensure `test-credentials.json`, `test-results/`, and `.auth/` are in `.gitignore`.

### Acceptance criteria

- [ ] All tests live in `tests/features/<feature>/` mirroring `src/features/`
- [ ] `e2e/` directory is removed
- [ ] `stripe-mock` binary is removed from `package.json` scripts
- [ ] `pnpm test` runs Vitest then Playwright in sequence
- [ ] Playwright captures screenshots on failure in `test-results/`
- [ ] All 5 personas have working storageState (admin, creator-new, creator-onboarded, brand-new, brand-onboarded)
- [ ] All existing test coverage is preserved or improved in the new structure
- [ ] `.gitignore` includes `test-results/`, `.auth/`, and any generated credential files
