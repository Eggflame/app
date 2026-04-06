# PRD: End-to-End Testing Framework

## Problem Statement

The application currently lacks an isolated, repeatable testing environment. Manual QA is time-consuming and error-prone. Existing e2e tests hit real infrastructure, making them flaky and hard to run locally. There is no way to test Stripe integration flows (Accounts/Connect, Subscriptions) without touching live or test Stripe environments, and the official `stripe-mock` binary lacks v2 API and Accounts support.

The team needs a self-contained testing framework that can run entirely offline, mock external dependencies (MongoDB, Stripe), and validate critical user flows across both browser and API layers.

## Solution

Build an isolated e2e testing framework with two test layers:

- **Playwright** for browser-level tests (admin CRUD, creator onboarding, auth flows)
- **Vitest** for API-level tests (Hono route handlers, server actions)

Both layers share a common test infrastructure:

- **mongodb-memory-server** provides a real MongoDB instance in-memory — no external database needed
- **MSW (Mock Service Worker)** intercepts all HTTP calls to Stripe's API, returning configurable responses with full v2 API/Accounts support
- **Global setup** creates 5 test personas (admin, creator-new, creator-onboarded, brand-new, brand-onboarded), authenticates them via Better Auth's login API, and stores session cookies in a JSON file for reuse across tests

The existing Playwright e2e tests will be replaced by tests written against this new framework.

## User Stories

1. As a developer, I want to run the full e2e test suite locally without any external services, so that I can validate changes before pushing
2. As a developer, I want tests to start with a pre-seeded database of known personas, so that I don't have to manually create test data in each test
3. As a developer, I want to write a Playwright test that logs in as an admin, so that I can test admin-only pages without manually authenticating
4. As a developer, I want to write a Playwright test that logs in as a new creator, so that I can test the onboarding wizard flow
5. As a developer, I want to write a Playwright test that logs in as an onboarded creator, so that I can test post-onboarding features
6. As a developer, I want to write a Playwright test that logs in as a new brand, so that I can test brand registration flows
7. As a developer, I want to write a Playwright test that logs in as an onboarded brand, so that I can test brand dashboard features
8. As a developer, I want the Stripe mock to return happy-path defaults for all common endpoints, so that most tests work without any Stripe-specific setup
9. As a developer, I want to use named scenario presets (e.g., "connect-onboarding-success", "subscription-payment-failed") to configure multi-step Stripe flows, so that I can test complex integrations concisely
10. As a developer, I want to override specific Stripe mock responses in a single test, so that I can test error handling and edge cases
11. As a developer, I want the Stripe mock to fail loudly (throw an error) if my code hits an unmocked endpoint, so that I catch missing mock coverage immediately
12. As a developer, I want MSW to intercept Stripe API calls at the HTTP level, so that the real Stripe SDK code runs unmodified in tests
13. As a developer, I want to write Vitest tests that import Hono route handlers directly, so that I can test API endpoints without spinning up a server
14. As a developer, I want to write Vitest tests for server actions with mocked `next/headers`, so that I can test action logic without a running Next.js server
15. As a developer, I want Vitest API tests to run in parallel, so that the API test suite stays fast
16. As a developer, I want Playwright tests to capture screenshots on failure, so that I can diagnose visual issues without re-running tests
17. As a developer, I want Playwright tests to run single-worker (sequential), so that tests sharing the in-memory database don't collide
18. As a developer, I want a single `pnpm test` command to run both Playwright and Vitest suites, so that I have one entry point for all tests
19. As a developer, I want test files organized to mirror `src/features/<feature>/`, so that I can find tests alongside the code they cover
20. As a developer, I want the mongodb-memory-server instance to persist for the entire test run (no wipe between files), so that globally-seeded data is available to all tests
21. As a developer, I want the global setup to write a `test-credentials.json` file with session cookies for each persona, so that both Playwright and Vitest tests can authenticate
22. As a developer, I want the framework to be fully offline — no network calls to Stripe, MongoDB Atlas, or any external service during tests

## Implementation Decisions

### Modules

Six modules compose the framework:

**1. Test DB Module**
- Uses `mongodb-memory-server` to spin up a single in-memory MongoDB instance for the entire test run
- Overrides the Prisma `DATABASE_URL` to point at the in-memory instance
- Runs Prisma's schema push against the in-memory DB during global setup
- Seeds 5 personas: admin, creator (new), creator (onboarded), brand (new), brand (onboarded)
- The instance is NOT wiped between test files — tests share the seeded state
- Torn down after the full suite completes

**2. Stripe Mock Module**
- Uses MSW to intercept all HTTP requests to `api.stripe.com` (and `connect.stripe.com` if applicable)
- Provides a default handler set covering happy-path responses for:
  - Accounts v2 API (create, retrieve, update connected accounts)
  - Subscriptions/Billing (create subscription, retrieve invoice, payment methods)
- Exposes named **scenario presets** for multi-step flows:
  - `connect-onboarding-success`: account creation → account update → onboarding complete
  - `subscription-active`: customer creation → subscription creation → invoice paid
  - `subscription-payment-failed`: subscription creation → invoice payment failed
  - Additional presets added as needed
- Individual tests can override specific handlers using MSW's runtime handler API (`server.use(...)`)
- **Strict mode**: any request to Stripe that doesn't match a handler throws an error, failing the test immediately
- No passthrough to real Stripe — fully offline

**3. Auth Helper Module**
- Programmatically calls the Better Auth login API endpoint for each persona during global setup
- Captures session cookies from the response
- Writes all persona credentials and cookies to `test-credentials.json`
- For Playwright: converts cookies into Playwright `storageState` format (one file per role)
- For Vitest: exports a helper to read cookies and attach them to request objects

**4. Global Setup/Teardown**
- Orchestrates startup: start mongodb-memory-server → push Prisma schema → seed personas → start MSW → login all personas → write credentials
- Orchestrates teardown: stop MSW → stop mongodb-memory-server → clean up temp files
- Shared between Playwright's `globalSetup` and Vitest's `globalSetup`
- Single entry point that both test runners reference

**5. Playwright Config**
- Extends existing Playwright config
- Configures `storageState` per-project (one Playwright project per persona/role)
- Enables screenshot-on-failure (`screenshot: 'only-on-failure'`)
- Keeps single worker (`workers: 1`) since tests share the in-memory DB
- Test directory: `tests/features/` mirroring `src/features/`
- Uses port 3001 (existing config)

**6. Vitest Config**
- Setup file initializes MSW server, connects to in-memory MongoDB, mocks `next/headers` (cookies, headers) and `next/cache` (revalidatePath, revalidateTag)
- Parallel execution enabled for test files
- Test directory: `tests/features/` (same parent, can coexist with Playwright tests via file naming convention, e.g., `*.api.test.ts` vs `*.e2e.test.ts`)
- Route handlers imported directly from their feature modules and called with constructed request objects

### Architecture Decisions

- **MSW over stripe-mock**: The official `stripe-mock` binary doesn't support v2 API or Accounts. MSW intercepts at the network layer, so the actual Stripe Node SDK runs unmodified — tests exercise real SDK serialization/deserialization
- **mongodb-memory-server over Testcontainers**: No Docker dependency required. Runs cross-platform. Fast startup (~2s)
- **Single DB instance, no wipe**: Seeding once and sharing state is faster. Tests that mutate data should create their own records rather than depending on seed data remaining unchanged. This is acceptable because the test personas are distinct enough that tests targeting different roles don't collide
- **Route handlers imported directly**: Avoids starting a full Next.js server for API tests. Each Hono route file exports its handler, which can be called with a constructed `Request` object
- **Mocking `next/headers` for server actions**: Server actions depend on `cookies()` and `headers()` from `next/headers`. Vitest mocks these modules to inject the test persona's session cookies, avoiding the need for a running Next.js server
- **Replacing existing e2e tests**: The current tests will be rewritten against the new framework rather than migrated incrementally. This avoids maintaining two test setups

### File Organization

```
tests/
  setup/
    global-setup.ts        # Orchestrator
    db.ts                  # mongodb-memory-server lifecycle
    stripe-mock/
      server.ts            # MSW server setup + strict mode
      defaults.ts          # Default happy-path handlers
      presets.ts           # Named scenario presets
    auth.ts                # Programmatic login + cookie capture
  fixtures/
    test-credentials.json  # Generated at runtime (gitignored)
  features/
    campaigns/
      campaigns.e2e.test.ts
      campaigns.api.test.ts
    creators/
      onboarding.e2e.test.ts
      creators.api.test.ts
    ...mirrors src/features/
```

## Testing Decisions

- **No dedicated tests for the test framework itself** — the e2e and API tests serve as validation that the infrastructure works. If the Stripe mock is misconfigured, tests fail. If auth helpers break, tests fail.
- **Good tests test external behavior**: call an API endpoint and assert on the response; navigate a page and assert on visible content. Never assert on internal implementation details (which function was called, what SQL was generated).
- **Test naming**: `*.e2e.test.ts` for Playwright browser tests, `*.api.test.ts` for Vitest API tests. This allows both runners to target the correct files via glob patterns.
- **Screenshot artifacts**: Playwright screenshots on failure are stored in a `test-results/` directory (gitignored). Useful for debugging CI failures in the future.

## Out of Scope

- **Webhook testing**: Simulating inbound Stripe webhook events is deferred to a later phase
- **CI integration**: Tests run locally/manually only for now. CI pipeline configuration will be added later
- **Email testing**: Email sending (Scaleway SDK) is not mocked or tested in this framework
- **Performance/load testing**: This framework covers functional correctness only
- **Visual regression testing**: Screenshot comparison (e.g., Percy, Chromatic) is not included
- **Multi-browser testing**: Playwright runs Chromium only

## Further Notes

- The `DISABLE_RATE_LIMIT=true` environment variable (already used in existing Playwright config) should be carried over
- `test-credentials.json` and `test-results/` must be added to `.gitignore`
- The `pnpm test` script should run Vitest first (faster feedback), then Playwright
- When adding new Stripe endpoints to the codebase, developers must add corresponding MSW handlers to the mock — strict mode ensures this isn't forgotten
- Scenario presets should be composable: a test can activate multiple presets if its flow touches both Accounts and Subscriptions
