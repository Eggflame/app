# Admin Brand & Creator Management

Admin panel for creating and managing brands and creators at `/admin/brands` and `/admin/creators`.

## Brand Management

### Creation Flow
1. Admin fills form: name, email, owner, slug, payment terms (default 30 days), optional billing info (address + tax ID)
2. Server action creates User, then Organization (type: brand) via Better Auth
3. Better Auth `afterCreateOrganization` hook auto-creates Stripe Customer
4. Billing info + payment terms saved to Organization, billing synced to Stripe
5. Magic link email sent to owner

### Brand Detail Page (`/admin/brands/[id]`)
Tabs: Profile (name/slug), Members, Invitations, Campaigns, Billing, Danger Zone

**Billing tab** includes: address, tax ID, payment terms (days), and Stripe Customer status card. Saved via `adminSaveBillingInfoAction` which syncs to Stripe.

## Creator Management

### Creation Flow
1. Admin fills form: name, email, owner, slug, optional platform metadata (platform dropdown + follower count entries)
2. Server action creates User, then Organization (type: creator) via Better Auth
3. Better Auth hook auto-creates Stripe Connect Account (Express dashboard, recipient config)
4. Platform metadata saved as JSON to Organization
5. Magic link email sent to creator

### Creator Detail Page (`/admin/creators/[id]`)
Tabs: Profile (name/slug), Members, Invitations, Campaigns, Settings, Stripe, Danger Zone

**Settings tab**: payout mode (auto/manual) and platform metadata (dynamic list of platform + follower count entries). Saved via `adminUpdateCreatorSettingsAction`.

**Stripe tab**: read-only Stripe Connect account status, onboarding progress, pending requirements. Includes a "Generate onboarding link" button (in the Payouts tab's Stripe Connect section) that calls `adminCreateOnboardingLinkAction` to create a fresh `account_onboarding` link via Stripe and copies the URL to the admin's clipboard for sharing with the creator.

### Creator List
The creator list table includes a **Stripe verification status** column showing: Verified (details submitted + can receive payouts), Incomplete (details submitted but can't receive), or Pending. Statuses fetched in parallel from Stripe API at page render.

## Key Files

| Area | Path |
|------|------|
| Schemas | `features/organizations/schemas/organization.ts` |
| Brand create action | `features/organizations/actions/admin-create-brand.ts` |
| Creator create action | `features/organizations/actions/admin-create-creator.ts` |
| Billing save action | `features/organizations/actions/admin-save-billing-info.ts` |
| Creator settings action | `features/organizations/actions/admin-update-creator-settings.ts` |
| Brand create modal | `features/brands/components/admin/create-brand-modal-content.tsx` |
| Creator create modal | `features/creators/components/admin/create-creator-modal-content.tsx` |
| Creator settings card | `features/organizations/components/admin/creator-settings-card.tsx` |
| Billing card | `features/organizations/components/admin/stripe-billing-card.tsx` |
| List columns | `features/organizations/components/admin/columns.tsx` |

## Platform settings (`/admin/settings`)

The admin organisation is a third subtype of `Organization` — a `Platform` row sibling to `Brand`/`Creator`. There is exactly one `Platform` in production: it carries Eggflame's legal name, registered address, tax ID, and tax ID type. Those values are consumed by self-billed creator invoices.

The `/admin/settings` page renders a form bound to the single `Platform` row and saves via `adminSavePlatformSettingsAction` (next-safe-action under `adminActionClient`, Zod-validated).

Bootstrap:

- `pnpm script:create-admin` creates the admin user, the admin organisation, and a `Platform` row in one shot.
- `pnpm script:migrate-admin-org-to-platform` repoints an existing admin organisation from `Brand` to `Platform` while preserving `organizationId` (so admin sessions and members stay attached). Idempotent.

`adminActionClient` resolves the active organisation's `Platform` row when the session has an `activeOrganizationId`, exposed as `ctx.platform` for downstream actions that need the platform's legal/tax fields.

## Data Model Notes

- `Organization.paymentTerms`: `Int?` -- default payment terms in days for brand invoicing
- `Organization.platformMetadata`: `Json?` -- array of `{platform, followerCount}` entries
- `Organization.payoutMode`: `String` (default "manual") -- "auto" or "manual" payout release
- Platform enum values: youtube, instagram, tiktok, twitter, linkedin, substack, other
