# Public API

Decisions behind the read-only REST API for brand and creator organizations, served at `/api/v0`. Product-level decisions (why it exists, why `v0`) live in `PRODUCT.md`.

## Language

**API key**:
A secret that lets an organization read its own data through the API. It belongs to the organization, not to the user who created it.
_Avoid_: token, access token, user key

API keys never expire. They live until the owner or an admin revokes them, and the key list shows when each key was last used. An expiring key would break a consumer's scheduled job without warning.

Only the organization owner creates and revokes API keys. A key outlives the user who created it, so the right stays narrow until organizations have more members.

**Organization kind**:
Brand or creator, derived from which sibling row exists for the organization. It is the only authorization input in `v0`.
_Avoid_: role, account type

## Money visibility follows today's boundary

The API shows each organization only the amounts it already sees outside the app.

- A brand sees invoice-level amounts only, as on its Stripe invoice: total, tax, paid, due, currency and status. Deliverables carry no amounts. The Stripe invoice is one rolled-up sum, and per-deliverable amounts would let a brand compute the platform fee.
- A creator sees its own payouts only: the transfer amount and the landed amount, each with its currency. Never the brand invoice, and never another creator's amount.

## Drafts do not exist in the API

Only active, completed and cancelled campaigns are visible. A draft campaign is 404, and so is its draft invoice. A draft is admin work in progress: line items and fee can still change. When an active campaign is voided and reverted to draft, it disappears from the API until it is reactivated. Reverts are rare, and the rule needs no extra state. The voided invoice stays visible to the brand with status `void`, because the brand already received it from Stripe.

## One set of paths, scoped by the key

Brands and creators call the same paths: `/campaigns`, `/campaigns/{id}`, `/deliverables/{id}`, `/invoices` for brands and `/payouts` for creators. The key decides which rows come back, and the schemas are the same for both kinds. A path that does not fit the key's organization kind (a creator calling `/invoices`) is 404. Filtered clicks are a field on the deliverable, not a separate endpoint.

Related objects always come as a small fixed summary: brand `{ id, name }`, creator `{ id, name }`, channel `{ id, name, platform }`. There is no `?expand=`, so each resource has one response shape. Lists use cursor pagination with `cursor` and `pageSize`.

## What each organization sees

- A brand sees its own campaigns, every deliverable on them (creator, channel, status, published URL, filtered clicks) and its invoices.
- A creator sees the campaigns it has a deliverable on, but only its own deliverables, never those of other creators on the same campaign.
- A record that belongs to another organization is 404, never 403, so the API does not confirm that it exists.
- Briefs are returned as Markdown, the format they are stored in. Internal notes never leave admin surfaces.
- Each API key may make 1,000 requests per hour. Beyond that the API answers 429 with the usual error envelope.
- Clicks follow the tracked-links rules: the filtered count only, and `null` for a deliverable without a tracked link, never 0.
