# Organization Onboarding Flow

Admin-initiated onboarding for brands and creators using better-auth organization plugin.

---

## Overview

```mermaid
sequenceDiagram
    participant Admin
    participant System
    participant Email
    participant NewUser

    Admin->>System: Create Organization + User
    System->>System: Create Organization (brand/creator)
    System->>System: Create User (unverified)
    System->>System: Add User as Member (owner)
    System->>Email: Send Magic Link
    Email->>NewUser: Magic Link Email
    NewUser->>System: Click Magic Link
    System->>NewUser: /onboarding (Step 1: Password)
    NewUser->>System: Set Password
    System->>NewUser: /onboarding (Step 2: Org Details)
    NewUser->>System: Complete Org Profile
    System->>NewUser: Redirect to /dashboard
```

---

## User Review Required

> [!IMPORTANT]
> **Magic Link Flow**: better-auth's `magicLink` plugin sends a one-time link. After clicking, we'll use a custom `afterSignIn` hook to check if `user.emailVerified === false` and redirect to `/onboarding`.

> [!WARNING]
> **First-time Password**: The user won't have a password initially. We'll create the account with `password: null`, then force password creation via a protected route.

---

## Proposed Changes

### Email Abstraction Layer

#### [NEW] [email.ts](file:///Users/timevci/Development/eggflame/app/src/lib/email.ts)

Simple abstraction — consumers call `email.send()`, provider is swapped internally:

```typescript
// Usage (never changes):
import { email } from "@/lib/email";
await email.send({ to, subject, html });

// Internal: swap provider by changing the implementation
// Currently: LoggerEmailProvider (logs to console)
// Future: just replace with ResendEmailProvider, etc.
```

Exports:

- `email.send({ to, subject, html })` — core send function
- `sendMagicLinkEmail(to, link)` — convenience wrapper

#### [NEW] Email Templates (react-email)

```
src/emails/
├── magic-link.tsx      # Magic link invitation email
└── components/
    ├── layout.tsx      # Shared email layout (header, footer)
    └── button.tsx      # CTA button component
```

Uses `@react-email/components` for email-safe HTML rendering.

---

### Authentication Config

#### [MODIFY] [auth.ts](file:///Users/timevci/Development/eggflame/app/src/lib/auth.ts)

- Add `magicLink` plugin for invitation flow
- Configure `sendMagicLink` using email abstraction
- Add database hook to mark new org owners as unverified

#### [MODIFY] [auth-client.ts](file:///Users/timevci/Development/eggflame/app/src/lib/auth-client.ts)

- Add `magicLinkClient` plugin

---

### Admin UI

#### [NEW] [page.tsx](file:///Users/timevci/Development/eggflame/app/src/app/admin/organizations/new/page.tsx)

Create Organization form with fields:

- Organization name (→ auto-generates slug)
- Organization type (brand/creator dropdown)
- Owner email
- Owner name

#### [NEW] [create-organization-form.tsx](file:///Users/timevci/Development/eggflame/app/src/components/admin/organizations/create-organization-form.tsx)

Client component with:

- Form validation (zod schema)
- Submit to server action
- Success/error handling

---

### Server Actions

#### [NEW] [organizations.ts](file:///Users/timevci/Development/eggflame/app/src/actions/organizations.ts)

`createOrganizationWithOwner` action:

1. Validate admin session
2. Create Organization via better-auth API
3. Create User (no password, emailVerified: false)
4. Add User as Member with role "owner"
5. Send magic link email via email abstraction

---

### Onboarding Flow (Server-Side Driven)

#### [NEW] [page.tsx](<file:///Users/timevci/Development/eggflame/app/src/app/(auth)/onboarding/page.tsx>)

This is a **Server Component** that acts as a traffic controller. It checks the user's state in the database and renders the appropriate independent form component. There is no shared client-side state between steps.

Logic:

1. Fetch User and their Organization.
2. **Check 1**: Does user have a password?
   - NO: Render `<OnboardingPasswordForm />`
   - YES: Proceed.
3. **Check 2**: Is organization metadata complete?
   - NO: Render `<OnboardingOrgProfileForm />`
   - YES: Redirect to `/dashboard`

#### [NEW] [create-password-form.tsx](file:///Users/timevci/Development/eggflame/app/src/components/auth/create-password-form.tsx)

**Independent Client Component**

- Used when user has no password (first login via magic link).
- Fields: Password, Confirm Password.
- Action: Updates user profile via `better-auth`.
- On Success: `router.refresh()` (triggers Server Component to re-evaluate and show next step).

#### [NEW] [create-org-profile-form.tsx](file:///Users/timevci/Development/eggflame/app/src/components/auth/create-org-profile-form.tsx)

**Independent Client Component**

- Used when user has password but org profile is incomplete.
- Fields dynamic based on Organization Type (Brand vs Creator).
- Action: Server Action to update organization metadata.
- On Success: `router.refresh()` (triggers redirect to dashboard).

#### [NEW] [create-org-profile-form.tsx](file:///Users/timevci/Development/eggflame/app/src/components/auth/create-org-profile-form.tsx)

Step 2: Organization profile form

For **brands**:

- Logo upload (optional)
- Additional metadata (stored in `organization.metadata`) (optional)

For **creators**:

- Logo upload (optional)
- Channels (LinkedIn, YouTube, Substack URLs) (required)
- Additional metadata (stored in `organization.metadata`) (optional)

---

### Middleware

#### [MODIFY] [middleware.ts](file:///Users/timevci/Development/eggflame/app/src/middleware.ts)

Add check for incomplete onboarding:

- Check user/org onboarding status
- If incomplete → redirect to `/onboarding`
- Exceptions: `/onboarding`, `/api/auth/*`, static assets

---

## File Summary

| Action | File                                                              | Purpose                            |
| ------ | ----------------------------------------------------------------- | ---------------------------------- |
| NEW    | `src/lib/email.ts`                                                | Email abstraction (logger for now) |
| NEW    | `src/emails/magic-link.tsx`                                       | Magic link email template          |
| NEW    | `src/emails/components/layout.tsx`                                | Shared email layout                |
| NEW    | `src/emails/components/button.tsx`                                | Email CTA button                   |
| MODIFY | `src/lib/auth.ts`                                                 | Add magicLink plugin               |
| MODIFY | `src/lib/auth-client.ts`                                          | Add magicLinkClient                |
| NEW    | `src/app/admin/organizations/new/page.tsx`                        | Admin create org page              |
| NEW    | `src/components/admin/organizations/create-organization-form.tsx` | Create org form                    |
| NEW    | `src/actions/organizations.ts`                                    | Server action for org creation     |
| NEW    | `src/app/(auth)/onboarding/page.tsx`                              | Multi-step onboarding page         |
| NEW    | `src/components/auth/create-password-form.tsx`                    | Password creation form             |
| NEW    | `src/components/auth/create-org-profile-form.tsx`                 | Org profile form                   |
| MODIFY | `src/middleware.ts`                                               | Force onboarding redirect          |

---

## Verification Plan

### Manual Testing

1. **Admin creates organization:**
   - Navigate to `/admin/organizations/new`
   - Fill form with test organization + email
   - Verify organization created in database
   - Verify user created with `emailVerified: false`
   - Check console/logs for magic link URL

2. **User onboarding flow:**
   - Open magic link from logs
   - Lands on `/onboarding` Step 1 (password)
   - Set password → advances to Step 2
   - Complete org profile (logo, channels if creator)
   - Verify redirect to `/dashboard`

3. **Onboarding enforcement:**
   - Try accessing `/dashboard` before completing onboarding
   - Verify redirect back to `/onboarding`
   - After completion, verify full access

### Automated Tests

- Unit test for `createOrganizationWithOwner` action (validate inputs, check DB writes)
- Integration test for email abstraction (verify logger output)
