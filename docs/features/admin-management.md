# Admin Brand & Creator Management

Admin panel for creating and managing brands and creators at `/admin/brands` and `/admin/creators`. There is no brand or creator self-serve portal — everything is operated by Eggflame staff. See [`auth.md`](./auth.md) for the role plumbing.

## Brand Management

### Creation Flow

1. Admin fills the create form: name, email, owner, slug, payment terms (default 30 days), optional billing info (address + tax ID).
2. Server action creates the `User`, then the `Organization` (type `brand`) via Better Auth, then the `Brand` row.
3. A `Stripe Customer` is created on the platform account and linked to the `Brand`.
4. Billing info + payment terms are saved on `Brand` and synced to the Stripe Customer.
5. A Better Auth **magic-link sign-in email** is sent to the owner (`auth.api.signInMagicLink`). Note: the recipient currently has no destination after authentication — there is no brand portal. The send is kept for the eventual self-serve surface; remove or ignore for now.

### Brand Detail Page (`/admin/brands/[id]`)

Tabs: Profile (name/slug), Members, Invitations, Campaigns, Billing, Danger Zone.

**Billing tab** includes: address, tax ID, payment terms (days), and a Stripe Customer status card. Saved via `adminSaveBillingInfoAction`, which syncs to Stripe and enforces the [brand-currency lock](./invoices.md#brand-currency).

## Creator Management

### Creation Flow

1. Admin fills the create form: name, email, owner, slug. Channels (social platforms) are added afterwards on the detail page, not at creation.
2. Server action creates the `User`, then the `Organization` (type `creator`) via Better Auth, then the `Creator` row.
3. A **Stripe Connect Account** (Express dashboard, recipient config) is created and linked to the `Creator`.
4. A Better Auth **magic-link sign-in email** is sent to the creator. Same caveat as brands: there is no creator portal today; the link has nowhere meaningful to land.

### Creator Detail Page (`/admin/creators/[id]`)

Tabs: Profile (name/slug), Members, Invitations, Campaigns, Settings, Stripe, Danger Zone.

**Settings tab** — payout mode (auto/manual) and the **Channels** list (a dynamic list of `{ platform, handle, url?, followerCount? }` entries, persisted to the `Channel` collection — one row per entry, related to `Creator` by `creatorId`). Saved via `adminUpdateCreatorSettingsAction` (mode) and `adminUpdateCreatorChannelsAction` (channels). The trash button on the last remaining channel row is disabled with a tooltip explaining the at-least-one-channel invariant — enforced by `canDeleteChannel` in `features/eligibility/eligibility.ts` and by the server action.

**Stripe tab** — read-only Stripe Connect account status, onboarding progress, pending requirements. Includes a **"Generate onboarding link"** button (`adminCreateOnboardingLinkAction`) that creates a fresh `account_onboarding` link via Stripe and copies the URL to the admin's clipboard for sharing with the creator. A separate `adminCreateDashboardLinkAction` opens the creator's Express dashboard.

### Creator List

The creator list table includes a **Stripe verification status** column showing Verified or Unverified, read from the denormalized `Creator.stripeVerified` column (kept current by the Connect `account.updated` webhook). The granular Incomplete vs Pending distinction is preserved on the creator detail page's Stripe tab.

## Key Files

| Area | Path |
|------|------|
| Brand schema | `features/brands/schema.ts` |
| Brand DB queries | `features/brands/db.ts` |
| Brand Stripe helpers | `features/brands/stripe.ts` |
| Brand create action | `features/brands/actions/admin-create-brand.ts` |
| Billing save action | `features/brands/actions/admin-save-billing-info.ts` |
| Brand create page | `features/brands/components/admin/brand-create-page.tsx` |
| Billing card | `features/brands/components/admin/stripe-billing-card.tsx` |
| Creator schema | `features/creators/schema.ts` |
| Creator DB queries | `features/creators/db.ts` |
| Creator Stripe helpers | `features/creators/stripe.ts` |
| Creator create action | `features/creators/actions/admin-create-creator.ts` |
| Creator settings action | `features/creators/actions/admin-update-creator-settings.ts` |
| Creator channels action | `features/creators/actions/admin-update-creator-channels.ts` |
| Creator onboarding link | `features/creators/actions/admin-create-onboarding-link.ts` |
| Creator settings section | `features/creators/components/admin/creator-settings-section.tsx` |
| Creator Stripe card | `features/creators/components/admin/stripe-account-card.tsx` |
| Channels schema + actions | `features/channels/` |

## Platform settings (`/admin/settings`)

`Platform` is its own Prisma model (sibling to `Brand` and `Creator`), backing the admin organisation. There is exactly one `Platform` row in production: it carries Eggflame's legal name, registered address, tax ID, and tax ID type. Those values are consumed by [self-billed creator invoices](./self-billed-invoices.md).

The `/admin/settings` page is split into two tabs:

- **Legal entity** — form bound to the single `Platform` row, saved via `adminSavePlatformSettingsAction` (next-safe-action under `adminActionClient`, Zod-validated).
- **Members** — TanStack datatable listing every `Member` of the Platform's `organizationId` (resolved via `getPlatformMembers()`), with columns Name, Email, Status (Active vs Pending — keyed off `User.emailVerified`), Joined. Default sort is Joined desc. Brand/creator members are excluded by the organisation filter. The toolbar exposes **Invite member** (reuses `InviteMemberDialog` / `adminInviteMemberAction` with `userRole="admin"`, so the invitee gets the `admin` Better Auth role and can actually reach `/admin/*`). Brand/creator detail pages mount the same dialog with the default `userRole="user"`. Pending rows show a **Resend invite** row action that calls `resendInvitationAction` (re-sends a magic link to `/set-password`); active rows hide the action since the user has already signed in.

Bootstrap:

- `pnpm script:create-admin` creates the admin user, the admin organisation, and a `Platform` row in one shot.
- `pnpm script:migrate-admin-org-to-platform` repoints an existing admin organisation from `Brand` to `Platform` while preserving `organizationId` (so admin sessions and members stay attached). Idempotent.

`adminActionClient` resolves the active organisation's `Platform` row when the session has an `activeOrganizationId`, exposed as `ctx.platform` for downstream actions that need the platform's legal/tax fields.

## Data Model Notes

- `Brand.paymentTerms` (`Int?`) — default payment terms in days for invoicing.
- `Brand.autoFinalizeInvoices` (`Boolean`) — see [invoices.md](./invoices.md#invoice-finalization-toggle).
- `Brand.currency` (`String`, default `"EUR"`) — see [invoices.md](./invoices.md#brand-currency).
- `Creator.payoutMode` (`String`, default `"manual"`) — `"auto"` or `"manual"`, see [payouts.md](./payouts.md#payout-mode).
- `Creator.currency` — populated from `account.defaults.currency` on Stripe Connect verification.
- `Channel` — separate model; one row per `{ platform, handle }` per creator. Replaced the earlier denormalized `platformMetadata` JSON column (see commit `2cd2447`).
- `ChannelPlatform` enum: `linkedin`, `youtube`, `substack`, `instagram`, `tiktok`, `twitter`, `other`.
