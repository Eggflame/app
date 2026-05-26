# Manual E2E Testing

This directory holds end-to-end test scripts for Eggflame, written for **manual execution**. Each file walks you through a feature area click-by-click so you can verify the app behaves correctly before a release, after a risky refactor, or whenever you want full-feature confidence.

There is no automation, no test runner, no seed scripts, no fixtures — you read the steps, perform them in the browser, and tick them off. You use whatever data is already in your dev database.

## How to use these docs

1. Get the environment running (see [Setup](#setup)).
2. Open the scenario file you want to run (e.g. `01-auth.md`).
3. Work top to bottom. Each step tells you exactly what to click/type and what you should see.
4. If a step's "Expect" doesn't match reality, stop and file a bug — don't continue, because later steps usually depend on earlier ones working.
5. Run scenarios in numerical order on the first full pass. Later scenarios depend on entities created in earlier ones (payouts need an invoice, invoices need a campaign, etc.).

For a quick smoke check, run just **01-auth**, **04-campaigns-structure**, **06-invoices**, **07-payouts** — that covers the money path end-to-end.

## Setup

You'll need:

- `pnpm dev` running on `http://localhost:3000`.
- An **admin account** you can log in with (your existing one is fine).
- **Stripe test mode** keys in `.env.local` (`STRIPE_SECRET_KEY=sk_test_…`, `STRIPE_WEBHOOK_SECRET=whsec_…`).
- The **Stripe CLI** for the invoice/payout scenarios: `brew install stripe/stripe-cli/stripe`, then in a separate terminal:

  ```bash
  stripe listen --forward-to localhost:3000/api/stripe/webhook
  ```

Keep the `pnpm dev` terminal visible — in dev, transactional emails (password resets, magic links) are logged there instead of being sent. You'll need to copy URLs out of it for some scenarios.

Open two browser windows:

- **Window A** — the app at `http://localhost:3000`.
- **Window B** — the [Stripe test dashboard](https://dashboard.stripe.com/test) so you can verify customers, invoices, and transfers actually got created.

## Conventions

### Naming the entities you create

Pick simple, memorable names for each test entity (the scenarios suggest values like "Acme", "Alice Creator", "Spring Launch"). If a name already exists in your DB and the create form rejects it, just add a suffix (your initials, a number, etc.) and continue — there's nothing magic about the suggested names.

### Verifying Stripe side effects

Many actions in the admin trigger Stripe:

| Action in app                    | What to look for in Stripe dashboard                        |
| -------------------------------- | ----------------------------------------------------------- |
| Create brand                     | New Customer (Customers tab)                                |
| Save brand billing info          | Customer's billing details populated                        |
| Pay invoice via test card        | Invoice flips to `paid`, PaymentIntent succeeded            |
| Generate creator onboarding link | Link starts with `connect.stripe.com/setup/…`               |
| Release payout                   | New Transfer (Transfers tab) to creator's connected account |

Always match on the **metadata** field in Stripe — Eggflame writes the internal entity id there. Names can collide; metadata won't.

### Webhook timing

After a Stripe action, allow up to 10 seconds before the app's UI reflects the new state (the webhook has to round-trip). Refresh the page if needed. If it doesn't update after 10s, check the Stripe CLI terminal for delivery errors.

### Money rules to remember while testing

- Enter amounts in major units (e.g. `125.00`, not `12500`).
- Invoices to brands are in the campaign's snapshotted currency (defaults to EUR via the brand).
- A creator's payout may display in their currency. **If FX conversion fails, the estimate is hidden** — that is correct behaviour, not a bug. Do not assert the converted amount equals the source amount.

### UI patterns you'll see everywhere

- Create/edit forms open in a **Dialog** (centered modal), not a side Sheet. (Exception: brand, creator, and campaign create flows are full-page forms with a sticky footer.)
- The submit button shows a small spinning circle (`Loader2`) while pending — the button text does **not** change to "Creating…" or "Saving…".
- Success and error feedback comes as a toast in the bottom right.
- Brand/creator/campaign create pages **auto-save a draft to localStorage** and restore it on refresh.
- Tables typically support search and column sort; pagination is cursor-based.

## Scenario index

| #   | File                                                   | What it covers                                            | Depends on |
| --- | ------------------------------------------------------ | --------------------------------------------------------- | ---------- |
| 1   | [01-auth.md](01-auth.md)                               | Login, logout, forgot/reset/set password, non-admin guard | —          |
| 2   | [02-brands.md](02-brands.md)                           | Brand CRUD, billing info, Stripe customer creation        | 1          |
| 3   | [03-creators.md](03-creators.md)                       | Creator CRUD, channels, Stripe Connect onboarding         | 1          |
| 4   | [04-campaigns-structure.md](04-campaigns-structure.md) | Campaign + line item CRUD, platform fee                   | 2, 3       |
| 5   | [05-campaigns-lifecycle.md](05-campaigns-lifecycle.md) | Status transitions, invalid-transition guards             | 4          |
| 6   | [06-invoices.md](06-invoices.md)                       | Create + pay invoice end-to-end with Stripe webhooks      | 4          |
| 7   | [07-payouts.md](07-payouts.md)                         | Release payout, FX, self-billed invoice retry             | 6          |
| 8   | [08-admins-settings.md](08-admins-settings.md)         | Admin user management, invite flow, settings page         | 1          |

If you want to run a scenario standalone, scan its **Preconditions** section — it tells you which entities need to exist. You can either create them quickly by hand or run the earlier scenario first.

## How each scenario file is structured

Every file follows this shape:

1. **Goal** — one line on what this proves.
2. **Preconditions** — what you need running and what entities must already exist.
3. **Test data** — the exact values to type. Adjust if they collide with what you already have.
4. **Steps** — numbered. Each step has a **Do:** (what to click/type) and **Expect:** (what you should see).
5. **Failure modes** — explicit negative cases to also run after the happy path.
6. **Cleanup** — what to remove or leave behind.

See [01-auth.md](01-auth.md) for the worked template.
