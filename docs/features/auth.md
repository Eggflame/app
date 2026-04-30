# Authentication

Role-based authentication system using BetterAuth with Prisma adapter and MongoDB.

## Overview

Authentication is the foundation of the Eggflame platform, supporting three user types:

- **Admin** - Eggflame staff who manage the platform
- **Brand** - Companies running marketing campaigns
- **Creator** - Content creators (invite-only registration)

## Implementation

### Server Configuration

**File:** [`src/lib/auth.ts`](../../src/lib/auth.ts)

**Key Features:**

- Prisma adapter with MongoDB provider
- Email/password authentication with server-side password policy (8-128 chars)
- `requireEmailVerification: true` — unverified users blocked from email/password sign-in
- `revokeSessionsOnPasswordReset: true` — all sessions invalidated on password reset
- `admin()` plugin for user management (impersonation, banning, session revocation)
- `apiKey()` plugin — Bearer token auth for the Hono API (100 requests/day rate limit)
- `organization()` plugin — brand/creator/admin org types, Stripe resources auto-created on org creation
- `magicLink()` plugin — invite-only sign-in via magic link (sign-up disabled, 7-day expiry)
- `nextCookies()` plugin — Next.js cookie handling
- Cookie prefix: `egflm`
- `allowUserToCreateOrganization: false` — org creation is admin-only
- `sendResetPassword` — built-in token-based password reset flow (1-hour expiry)
- `trustedOrigins` — CSRF whitelist from `NEXT_PUBLIC_APP_URL`
- `useSecureCookies` — forced in production
- Session `cookieCache` — 5-minute cache to reduce DB reads
- Global rate limiting: 10 requests/minute (disabled when `DISABLE_RATE_LIMIT=true`)
- Per-endpoint rate limits: sign-in (5/min), magic-link (3/min), password reset (3/5min)
- Audit logging via `databaseHooks` — session creation events
- 7-day session expiry with 1-day refresh interval

### Client Configuration

**File:** [`src/lib/auth-client.ts`](../../src/lib/auth-client.ts)

React hooks for authentication, exported from `authClient`:

- `signIn`, `signUp`, `signOut`, `useSession`, `getSession`
- `adminClient()` — admin management
- `organizationClient()` — org management with inferred additional fields
- `magicLinkClient()` — magic link sign-in
- `apiKeyClient()` — API key management

### API Routes

**File:** [`src/app/api/auth/[...all]/route.ts`](../../src/app/api/auth/[...all]/route.ts)

All auth endpoints available at `/api/auth/*`

### Route Guards

**File:** [`src/lib/auth-helpers.ts`](../../src/lib/auth-helpers.ts)

Composable server-side guards that chain together. Each calls `redirect()` or `notFound()` if the user doesn't meet the requirement:

| Guard              | Requirement                                          | On failure         |
| ------------------ | ---------------------------------------------------- | ------------------ |
| `requireAuth()`    | User is logged in + has set a password + has an active organization (guaranteed non-null) | Redirect `/login` or `/set-password` |
| `requireBrand()`   | Above + org type is `brand` + has `stripeCustomerId` | 404 Not Found        |
| `requireCreator()` | Above + org type is `creator` + has `stripeAccountId` | 404 Not Found       |
| `requireAdmin()`   | User is logged in + has set a password + role is `admin` (skips organization fetch) | 404 Not Found      |

Internally, `requireSession()` (private) handles authentication and password checks. `requireAuth()` builds on it by adding organization resolution. `requireAdmin()` uses `requireSession()` directly to avoid the unnecessary organization fetch.

`requireBrand()` injects `ctx.stripeCustomer`; `requireCreator()` injects `ctx.stripeAccount`.

**Auth Flow:**

```
Not logged in → /login
Logged in, no password set → /set-password (skipped for admins)
Logged in, wrong org type → 404
Logged in, missing Stripe resource → 404
Everything complete → /dashboard
```

**Usage in pages:**

| Page            | Guard used                      |
| --------------- | ------------------------------- |
| `/dashboard`    | `requireBrand()` / `requireCreator()` |
| `/admin/*`      | `requireAdmin()` (in layout)    |

## Authentication Flows

### Creator Invitation (Magic Link)

1. Admin invites creator → `auth.api.signInMagicLink()` sends email
2. Creator clicks magic link in email → auto-authenticated via `GET /api/auth/magic-link/verify`
3. Redirected to `/set-password` → sets password
4. Redirected to `/onboarding` → completes onboarding steps
5. Redirected to `/dashboard`

### Brand Sign-up (Email/Password)

1. Brand fills sign-up form at hidden URL → user + org created
2. Redirected to `/set-password` (if no password) or `/onboarding`
3. Onboarding: Billing → Completed
4. Redirected to `/dashboard`

### Password Reset (Token-based)

1. User clicks "Forgot password" on `/forgot-password`
2. Enters email → `authClient.requestPasswordReset()` sends reset link
3. User clicks link → lands on `/reset-password?token=X`
4. Enters new password → `authClient.resetPassword()` validates token and updates password
5. All existing sessions revoked → redirected to `/login`

### Email/Password Login

1. User enters email + password on `/login`
2. Server validates credentials via `auth.api.signInEmail()`
3. Session created → redirected to `/dashboard`

### API Key Authentication

1. API middleware extracts `Authorization: Bearer <key>`
2. Verifies key via `auth.api.verifyApiKey()`
3. Resolves organization via Member lookup
4. Sets `organizationId` and `scopes` in context

## User Roles

| Role      | Description      | Registration      |
| --------- | ---------------- | ----------------- |
| `admin`   | Eggflame staff   | Manual/Seed only  |
| `brand`   | Company accounts | Hidden signup URL |
| `creator` | Content creators | Invite-only       |

## Database Schema

**Models:** User, Session, Account, Verification, Organization

Organization additional fields:

| Field               | Type                              | Notes                  |
| ------------------- | --------------------------------- | ---------------------- |
| `type`              | `"brand" \| "creator"` (Prisma enum `OrganizationType`) | Required, defaults to `"creator"` |
| `stripeCustomerId`  | string                            | Optional, brands only  |
| `stripeAccountId`   | string                            | Optional, creators only |
| `billingAddress`    | JSON                              | Optional               |
| `taxId`             | string                            | Optional               |
| `approvalStatus`    | `"pending" \| "approved" \| "rejected"` | Optional        |

### Creator onboarding gate

A creator-org cannot transition to `approvalStatus = "approved"` until its Stripe Connect account is verified (`Creator.stripeVerified === true`). The check lives in [`adminSetApprovalStatusAction`](../../src/features/admins/actions/admin-set-approval-status.ts); when an admin tries to approve an unverified creator, the action throws `ActionError` naming the missing prerequisite. Brand and Platform org approvals are not affected.

Tax fields (`Creator.taxId`, `taxIdType`, `taxCountry`) are denormalized from the Stripe Account on the `account.updated` webhook ([`handleAccountUpdated`](../../src/features/creators/webhooks.ts)) but are NOT required for approval — individuals are accepted. Stripe never returns the raw `tax_id` value through the API, so `taxId` may remain null even after verification; only `taxIdType` and `taxCountry` are reliably populated.

`Creator.selfBillingAgreedAt` and `Creator.stripeBuyerCustomerId` are reserved for future slices (T&C acceptance and lazy buyer-customer caching, respectively).

See [`prisma/schema.prisma`](../../prisma/schema.prisma) for full schema.

## Environment Variables

```bash
BETTER_AUTH_SECRET=your-secret-key
BETTER_AUTH_URL=http://localhost:3000
```

## Email Templates

| Template | File | Purpose |
| -------- | ---- | ------- |
| Invitation | `src/emails/invitation-email.tsx` | Magic link sign-in for invited users |
| Password Reset | `src/emails/reset-password-email.tsx` | Token-based password reset link |

## Security Configuration

- **Trusted origins**: CSRF whitelist from `NEXT_PUBLIC_APP_URL`
- **Secure cookies**: Enforced in production
- **Session caching**: 5-minute cookie cache (compact strategy)
- **Rate limiting**: Global 10/min + per-endpoint overrides for sensitive routes
- **Password policy**: 8-128 chars (server-enforced), client-side checks for uppercase/number/special char
- **Session revocation on password reset**: All sessions invalidated
- **Audit logging**: Session creation events logged via `databaseHooks`
- **User self-service disabled**: `deleteUser` and `changeEmail` both disabled
