# Handoff: migrate creator Connect webhook to Stripe v2 event destination

## Problem investigated

A creator (`acct_1TgkdlGmUmaoGXyY`, org `6a294f5cee969e283f5c6f8b`) showed `stripeVerified: false` in the DB despite Stripe having fully verified the account. Three identical `"Updated creator from Stripe account event"` logs appeared in GCP Cloud Run at `11:57` (production, revision `production-00005-svb`).

### Root cause (confirmed)

- Creator accounts are **v2** (`stripe.v2.core.accounts.*`), but the Connect webhook was wired for **v1** events (`account.updated`, `capability.updated`, `person.updated`) via `stripe.webhooks.constructEvent`.
- The three logs were the onboarding-_submission_ burst at 11:57, when capabilities were still `pending` → handler correctly wrote `false`.
- The async `pending -> active` capability flip on a v2 account is emitted **only** as a v2 thin event (`...capability_status_updated`), delivered to a v2 event destination. The endpoint was **not subscribed** to it (user confirmed), so nothing ever re-ran the derivation and `stripeVerified` froze at `false`.
- Live account check (via raw `curl` to `/v2/core/accounts/{id}`) proved Stripe had `card_payments` = `active`, `stripe_transfers` = `active`, `requirements.entries` = `[]` → `deriveStripeVerified` would return `true`. Genuine sync gap, not an unverified account.

The handler is purely reactive with **no reconciliation fallback** (no polling/on-read refresh), so any missed event causes permanent drift.

## Decisions made

- User chose to **consolidate onto v2 and retire the v1 path**, reusing the **existing `/connect` route and `STRIPE_CONNECT_WEBHOOK_SECRET`** (already provisioned in GCP/workflows) rather than adding a new endpoint. (A separate `/v2` route was briefly created then deleted.)
- User will **manually fix the 4 stale creator rows** in the DB; no re-sync script was built.

## Code changes (complete, typechecks + biome clean)

See `git diff` for specifics. Files:

- `src/lib/stripe-v2-webhook.ts` (new) — v2 sibling of `src/lib/stripe-webhook.ts`; verifies with `stripe.parseEventNotification`, dispatches on `EventNotification.type`, same allowlist/logging/error shape.
- `src/app/api/stripe/webhook/connect/route.ts` (rewritten) — now a v2 event destination using `handleStripeV2Webhook`. Handles 6 types, all routing to existing `handleAccountUpdated(related_object.id)`:
  `v2.core.account.updated`, `...[configuration.merchant].capability_status_updated`, `...[configuration.recipient].capability_status_updated`, `v2.core.account[requirements].updated`, `v2.core.account[identity].updated`, `v2.core.account[defaults].updated`.
- Comment/doc updates: `src/app/api/stripe/webhook/route.ts` header, `env.example`, `docs/features/payouts.md`, `docs/features/creator-stripe-setup.md`.

Untouched: `handleAccountUpdated` (`src/features/creators/webhooks.ts`), `deriveStripeVerified`/`deriveCreatorStripeAccount` (`src/features/creators/stripe-verified.ts`, `stripe-account.ts`), and the v1 platform webhook (`invoice.*`/`transfer.*`) which legitimately stays v1.

Stripe SDK is v22.0.1; API version pinned `2026-03-25.dahlia` (`src/config/stripe.ts`). v22 uses `parseEventNotification` (NOT `parseThinEvent`); notification has `.type`, `.id`, `.related_object.{id,type,url}`, `.fetchRelatedObject()`, `.fetchEvent()`.

## NOT yet done — required for this to work in production

1. **Stripe Dashboard**: reconfigure the creator Connect destination as a **v2 event destination** pointed at `…/api/stripe/webhook/connect`, subscribed to _exactly_ the 6 types above (handler 400s on any unlisted type → repeated 400s can mark the destination unhealthy).
2. **GCP Secret Manager**: update `PROD_STRIPE_CONNECT_WEBHOOK_SECRET` and `SANDBOX_STRIPE_WEBHOOK_SECRET_CONNECT` to the **new event destination's signing secret** (env var name unchanged, so `production.yaml`/`devserver.yaml` need no edits; the value differs because v2 destinations sign differently).
3. User to manually fix the 4 stale creator rows.

## Open question posed to user (unanswered)

Whether to keep the fuller 6-type coverage or trim to the strict minimum (`capability_status_updated` x2 + `[requirements].updated`). `account.updated`/`identity`/`defaults` were included for catch-all + denormalized `currency`/`taxIdType`/`taxCountry` reconciliation.

## Suggested follow-ups (raised, not adopted)

- Add a **reconciliation fallback** (periodic or on-read `getCreatorStripeAccount` refresh) so missed events self-heal — the event-only design has no safety net.

## Doc drift noticed (optional cleanup)

`docs/features/creator-stripe-setup.md` condition 3 describes `requirements.summary.minimum_deadline.status`, but `deriveStripeVerified` actually keys off `currentlyDue` (entries with `awaiting_action_from === "user"`). Not corrected this session.

## Suggested skills for next session

- `/verify` or `/run` — exercise the webhook locally (e.g. Stripe CLI `stripe listen`/trigger against `/api/stripe/webhook/connect`) once the destination is configured.
- `/code-review` — before opening the PR.
