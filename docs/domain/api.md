# Public API

Decisions behind the read-only REST API for brand and creator organizations, served at `/api/v0`. See [`../GLOSSARY.md`](../GLOSSARY.md) for the definitions of **API key** and **Organization kind**.

## Why `v0` and key lifecycle

- `v0` ships without a design partner so the payload shape can change without notice until a real consumer locks in `/api/v1`.
- An API key belongs to the organization, not to the user who created it. Any member of the brand or creator organization creates and revokes keys in Settings, because members have no roles. Admins list and revoke any organization's keys from its admin page, but never create one: there are no admin keys.
- The secret is shown once, when the key is created. Only its first characters are stored readable, for the key list.
- API keys never expire. They live until a member or an admin revokes them, and the key list shows when each key was last used. An expiring key would break a consumer's scheduled job without warning.
- `Organization kind` (`brand` or `creator`, derived from which sibling row exists) is the only authorization input in `v0`.

## Money visibility follows today's boundary

The API shows each organization only the amounts it already sees outside the app:

- A brand sees invoice-level amounts only, as on its Stripe invoice: total, tax, paid, due, currency, and status. Deliverables carry no amounts. The Stripe invoice is one rolled-up sum, and per-deliverable amounts would let a brand compute the platform fee.
- A creator sees its own payouts only: the transfer amount and the landed amount, each with its currency. Never the brand invoice, and never another creator's amount.
- Campaign and deliverable reads hide draft campaigns from everyone. They also hide cancelled campaigns from creator keys, as the creator app does. Brand keys still see cancelled campaigns.
