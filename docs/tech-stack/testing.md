# Testing

Two layers: fast Vitest unit tests colocated with source, and a fully sandboxed Playwright end-to-end suite that boots the real production build against an in-memory database.

```bash
pnpm test          # Vitest, single run
pnpm test:watch    # Vitest in watch mode
pnpm test:e2e      # Playwright (boots the whole sandbox)
pnpm test:e2e:ui   # Playwright UI mode
```

## Unit tests (Vitest)

**Config:** [`vitest.config.ts`](../../vitest.config.ts). Node environment, `vite-tsconfig-paths` for the `@/*` aliases, and tests are colocated: `src/**/*.test.ts` next to the module under test.

Unit tests never touch a database, Stripe, or the network. They cover pure modules directly and everything else through hoisted mocks at the `src/lib` seam.

### Pure modules

Mappers, schemas, formatters and config are tested by calling them directly, e.g. [`src/features/invoices/db.test.ts`](../../src/features/invoices/db.test.ts) exercises the `toEnrichedInvoice` row mapper with fabricated Prisma rows and [`src/features/invoices/stripe.test.ts`](../../src/features/invoices/stripe.test.ts) does the same for the Stripe field extractor.

### Mocking at the lib seam

Modules that call infrastructure are tested with hoisted `vi.mock` factories for `@/lib/prisma`, `@/lib/stripe` and `@/lib/logger`. The factory returns plain objects of `vi.fn()`s, so the real feature code (`db.ts`, `stripe.ts`, `webhooks.ts`) executes against the mocks and assertions can pin down the exact queries and API calls it makes. See [`src/features/brands/db.test.ts`](../../src/features/brands/db.test.ts): it asserts the literal `where`/`select` shape passed to `db.invoice.findFirst`, not just the return value.

House rules visible across the suite:

- **`as never` casts** for fabricated payloads. Prisma and Stripe types are huge; tests build only the fields the code reads and cast the fixture (`mockResolvedValue({...} as never)`). The same cast feeds deliberately invalid inputs through typed signatures.
- **Fake timers for date logic.** Tests that depend on "now" use `vi.useFakeTimers({ now })` (e.g. [`src/features/invoices/actions/admin-create-invoice.test.ts`](../../src/features/invoices/actions/admin-create-invoice.test.ts)) so due-date arithmetic is deterministic.
- **Exact-call assertions.** Calls to Stripe are asserted with full argument lists, including idempotency keys (`{ idempotencyKey: "invoice-inv_1-admin-finalize-finalize" }`), because those keys are behaviour: they are what makes a retried action safe.
- **Ordering matters.** Where sequencing is the point (Stripe first, DB mirror second), tests compare `mock.invocationCallOrder` rather than just call counts.

### Server action tests

Every action test starts with a self-contained `vi.mock("@/lib/safe-action")` factory that replaces the next-safe-action clients with a pass-through stub (see [`src/features/invoices/actions/admin-finalize-invoice.test.ts`](../../src/features/invoices/actions/admin-finalize-invoice.test.ts)). The stub:

- runs the **real Zod schema** via `schema.parse`, returning `{ validationErrors }` on failure, so the validation boundary is tested for free
- runs the **real handler** with a fabricated admin `ctx` (`user`, `session`, `platform`), so auth middleware is bypassed but the handler logic is not
- mimics the next-safe-action result envelope: `{ data }` on success, `{ serverError: message }` when the handler throws `ActionError`
- **rethrows anything that is not an `ActionError`**, deliberately: unexpected exceptions must fail the test loudly instead of being swallowed into an envelope

The factory must stay self-contained (it defines its own `ActionError` class) because `vi.mock` is hoisted above imports and cannot close over file-level variables.

## End-to-end tests (Playwright)

**Config:** [`playwright.config.ts`](../../playwright.config.ts). `pnpm test:e2e` is the whole story: no local MongoDB, no Stripe account, no env file needed.

### Layout

| Path            | Purpose                                                            |
| --------------- | ------------------------------------------------------------------ |
| `tests/setup/`  | Sandbox provisioning: env, server bootstrap, admin seed            |
| `tests/helpers/`| Spec-side utilities: session login, test-side Prisma client        |
| `tests/e2e/`    | Browser specs (`browser` project, Desktop Chrome)                  |
| `tests/api/`    | HTTP-level specs via Playwright's `request` fixture (`api` project, no browser) |
| `tests/fakes/`  | Fake external services (Stripe), served on the fake-services port  |

### Sandbox architecture

[`tests/setup/sandbox.ts`](../../tests/setup/sandbox.ts) is the single source of truth for the sandbox: ports, database URL, admin credentials, and the dummy env the app boots with. Both the Playwright process and the web-server wrapper import it, which is why the ports are fixed rather than random: the connection string must be derivable in both processes without passing state between them.

| Port  | What                                        | Override        |
| ----- | ------------------------------------------- | --------------- |
| 27031 | In-memory MongoDB (not 27017, so a local `mongod` is never touched) | `E2E_MONGO_PORT` |
| 3110  | App under test (`next start`)               | `E2E_APP_PORT`  |
| 3112  | Fake external services (Stripe)             | `E2E_FAKE_PORT` |

Playwright's `webServer.command` runs [`tests/setup/server.ts`](../../tests/setup/server.ts), which provisions everything in strict order:

1. Boot an in-memory **MongoDB single-node replica set** (`mongodb-memory-server`, replica set `rs0`, db `eggflame_e2e`). A replica set is required because Prisma's MongoDB connector uses transactions.
2. `prisma db push --skip-generate` so every index from the schema exists.
3. Seed the admin via [`tests/setup/seed-admin.ts`](../../tests/setup/seed-admin.ts): `admin@eggflame.com` / `HelloWorld123!`, plus the Eggflame organization and `Platform` row. The seed marks the user `emailVerified` directly in the DB because sign-in enforces verification and the sandbox has no verification flow.
4. `next build`, then `next start` on port 3110.

There is **no `globalSetup`**: Playwright starts and awaits `webServer` before global setup runs, and the app needs its database to boot, so the wrapper owns the whole sandbox. `reuseExistingServer` is on outside CI, so a warm sandbox is reused across runs; the webServer timeout is generous (10 minutes) to cover the first MongoDB binary download plus a cold `next build`.

**Serial on purpose:** `workers: 1` and `fullyParallel: false`. All specs share one app and one database, and the fake-services server keeps global state, so parallel workers would bleed into each other.

### No external services

Everything runs with dummy secrets from `sandboxEnv`:

- **Stripe:** `STRIPE_API_BASE_URL` points the real Stripe SDK at the fake-services port (3112). `src/lib/stripe.ts` applies the override as SDK `host`/`port`/`protocol` options and guards production by **key prefix, not `NODE_ENV`**: the sandbox runs a real `next build` + `next start`, both of which force `NODE_ENV=production`, so the only reliable tripwire is refusing the override when `STRIPE_API_KEY` starts with `sk_live_`. The fake Stripe server lives in `tests/fakes/`; until a spec depends on it, Stripe calls fail fast with `ECONNREFUSED` instead of ever reaching the real API.
- **Email:** all `SCW_*` variables stay unset, so `src/lib/email.ts` falls back to the logger provider and no mail leaves the machine.
- **Rate limiting:** `DISABLE_RATE_LIMIT=true` turns off Better Auth's limiter so repeated logins across specs do not throttle.

### Spec-side helpers

- [`tests/helpers/auth.ts`](../../tests/helpers/auth.ts): `signInAsAdmin()` logs in over plain HTTP against `/api/auth/sign-in/email` and returns the session cookies; nothing from `@/lib/auth` is imported into the Playwright process. Because the app is a production build, the cookie is `__Secure-`-prefixed; Chromium treats `127.0.0.1` as trustworthy, so Secure cookies still flow over http. `applySessionCookies()` installs them on a browser context, `cookieHeader()` serializes them for `request`-fixture specs.
- [`tests/helpers/db.ts`](../../tests/helpers/db.ts): a dedicated `PrismaClient` pointed at the sandbox `DATABASE_URL`. Specs seed and inspect data through this client instead of `@/lib/prisma`, which would drag the app's env-parsing side effects into the Playwright process.

## Conventions for new tests

- **Uniqueness over cleanup.** The database lives for the whole run and specs share it. Seed rows with unique identifiers (slugs, emails) per spec instead of truncating between tests; assertions should scope to what the spec created.
- **No time mocking in e2e.** Fake timers stop at the unit layer. When a spec needs "an invoice from last month", backdate the row through the test-side Prisma client rather than bending the app's clock.
- **Tests never hit external services.** Unit tests mock the `src/lib` seam; e2e specs go through the fakes on port 3112. If a new integration is added, it gets a fake or a logger fallback before it gets a spec.

### Selector conventions (browser specs)

Hard-won rules from flake-hunting; follow them for any new browser spec.

- **Scope page-content assertions to `getByRole("main")`.** During hydration the page briefly contains two copies of its content: the server-rendered copy (later removed, and living outside `<main>`) and the client copy. An unscoped `getByText` can resolve to 2 elements and trip strict mode depending on timing.
- **Scope tab-panel interactions to the client-rendered panel.** Radix ids differ between the server pass (`radix-_R_..._`) and the client pass (`radix-_r_..._`), and CSS id matching is case-sensitive, so `page.locator('[id^="radix-_r_"][id$="-content-overview"]')` matches only the interactive client copy. See `hydratedOverviewPanel` in [`tests/e2e/billing-info.spec.ts`](../../tests/e2e/billing-info.spec.ts).
- **Blur before asserting submit state.** Edit forms validate `onBlur` and gate the submit button on `isValid`. Playwright's `fill()` never blurs, so call `.blur()` on the last filled input before expecting the submit button to be enabled.
- **Toasts collide with the activity feed.** Success toasts often share text with a feed entry ("Campaign activated" vs "Campaign activated · payouts seeded"). Use `{ exact: true }`, or `.first()` when the feed entry itself only exists after success.
- **Combobox options need an unambiguous match.** `getByRole("option", { name: /United States/ })` matches three countries; anchor the pattern so exactly one option matches (`/United States \(US\)/`).
- **Injected Stripe faults are consumed one per SDK call.** The fake replies with `stripe-should-retry: false`, so the SDK does not retry an injected failure. `failNext(route, { times: n })` arms exactly `n` failing calls; extra armed faults leak into later requests in the same spec, so default to a single fault unless the flow really makes several calls.
