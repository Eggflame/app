# Glossary

Canonical terms for Eggflame's domain models, UI copy, and APIs. Use the exact term on the left and avoid the synonyms on the right.

| Term | Exact Meaning in Eggflame | Avoid (in UI, API, and new code) |
|---|---|---|
| **Organization** | A business entity represented by a sibling `Brand`, `Creator`, or `Platform` row linked by `organizationId` (no `type` discriminator column). | `user`, `account`, `tenant`, `client` |
| **Organization kind** | Whether an organization is a `brand` or a `creator`, derived from which sibling row exists. | `role`, `account type`, `user type` |
| **User** | A Better Auth login identity (`email`, session) that belongs to an organization or admin staff. | Mixing `User` with `Creator` or `Brand` |
| **Line item** (`CampaignLineItem`) | The commercial engagement on a campaign: one creator plus agreed amount in campaign currency. Locked once the campaign leaves `draft`. | Calling it a `deliverable` in billing or fee math |
| **Deliverable** | The 1:1 execution and sign-off record for a line item (`pending` / `approved` status, brief, published URL, channel, and tracked link). Gates payout release. | `task`, `post`, `submission`, or adding a `rejected` state. Exception: brand-facing UI (`/brand`) calls a deliverable a "post", because that is the brand's word for it. |
| **Invoice** | The brand-side bill on Eggflame's platform Stripe account (`sum(lineItems) + platform fee`). One live invoice per campaign. | Confusing it with a creator's `Self-billed invoice` |
| **Self-billed invoice** | Proof-of-expense invoice issued on the creator's connected Stripe account (`issuer: self`, `paid_out_of_band: true`) when a payout is released. | `creator invoice`, `bill`, or showing it to brands |
| **Payout** vs **Release** | A `Payout` row is seeded as pending when a campaign activates. **Releasing** a payout executes the Stripe Connect Transfer and issues the self-billed invoice. | Calling a pending payout row a `transfer` before money moves |
| **Work status** (`/creator`) | Creator-facing deliverable and payout state: `Pending` (unapproved), `Processing` (approved, transfer not yet sent), `Paid` (transfer sent). | Exposing *why* a payout is `Processing` (never mention unpaid brand invoices to creators) |
| **Tracked link** vs **Not tracked** | A deliverable with a `TrackedLink` row (`go.eggflame.com/<slug>`) vs one without a row. Missing link renders as `"Not tracked"`, never `0 clicks`. | Coalescing an untracked deliverable to `0`, or allowing vanity slugs |
| **Filtered clicks** | Bot-filtered click count (`filteredClickCount`), the only click metric shown in surfaces or summed across a campaign. | Showing raw `clickCount` outside the admin bot-delta note, or ranking CPC across channels |
| **API key** | Organization-scoped read-only secret for `/api/v0` that belongs to the organization and never expires until revoked. | `token`, `access token`, `user key` |
| **Status label** | The word a user reads for a state, defined once per kind of object in the status registry. An admin reads a payout as `Awaiting payment` (the brand must pay), `Needs sign-off` (approve the deliverable), `Ready to release`, or `Released`. An unreleased payout of a cancelled campaign reads `Cancelled`, and of an archived campaign `Archived`. A brand reads its invoice as `To pay`, `Overdue`, `Paid`, or `Closed`. | Writing a status word at a call site, calling a payout `Pending` in the admin app, using `Awaiting` for something the reader must do, or showing Stripe's `open`, `void`, or `uncollectible` to a brand or creator |

Set phrases that are not synonyms: `Stripe account`, `bank account`, `connected account`, `payment account`.

A test reads this table and fails on UI text with a banned word. It reads the backticked words at the start of an "Avoid" cell. It skips a word that is also a term.
