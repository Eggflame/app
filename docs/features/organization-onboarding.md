# Organization Onboarding Flow

Admin-initiated onboarding for brands and creators using better-auth organization plugin with OTP verification.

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
    System->>Email: Send OTP
    Email->>NewUser: OTP Email
    NewUser->>System: Click Link or Enter OTP
    System->>NewUser: /onboarding/user (Step 1: Password)
    NewUser->>System: Set Password
    System->>NewUser: /onboarding/organization (Step 2: Org Details)
    NewUser->>System: Complete Org Profile
    System->>NewUser: Redirect to /dashboard
```

---

## User Review Required

> [!IMPORTANT]
> **OTP Flow**: We use better-auth's `emailOTP` plugin instead of Magic Link. This provides a more secure and familiar "verify email" experience, which can also handle "forgot password" flows in a unified way. The OTP email contains both a code and a clickable link.

> [!WARNING]
> **First-time Password**: The user is created without a password. The `/onboarding/user` page forces password creation before allowing access to the dashboard.

---

## Implemented Changes

### Email System

#### [NEW] [email.ts](file:///Users/timevci/Development/eggflame/app/src/lib/email.ts)

Simple abstraction for sending emails. Currently uses a logger in development but can be swapped for providers like Resend.

#### [NEW] [otp-email.tsx](file:///Users/timevci/Development/eggflame/app/src/emails/otp-email.tsx)

React Email template for OTP verifications. Handles:

- Sign In invitation
- Email Verification
- Password Reset

### Authentication Config

#### [MODIFY] [index.ts](file:///Users/timevci/Development/eggflame/app/src/lib/auth/index.ts)

- Replaced `better-auth` config
- Added `emailOTP` plugin
- Configured `organization` plugin with `type` (brand/creator) and `onboardingComplete` fields
- Configured `user` schema with `onboardingComplete` field

### Admin UI

#### [NEW] [page.tsx](file:///Users/timevci/Development/eggflame/app/src/app/admin/organizations/new/page.tsx)

#### [NEW] [create-organization-form.tsx](file:///Users/timevci/Development/eggflame/app/src/components/admin/organizations/create-organization-form.tsx)

Admin form to create new organizations. Inputs:

- Organization Name
- Slug (auto-generated)
- Type (Brand/Creator)
- Owner Name
- Owner Email

### Server Actions

#### [NEW] [organizations.ts](file:///Users/timevci/Development/eggflame/app/src/actions/organizations.ts)

`createOrganizationWithOwner` action:

1. Creates Organization
2. Creates User (role: user)
3. Adds User to Org (role: owner)
4. Sends OTP for initial sign-in

### Onboarding Flow (Split Pages)

Instead of a single traffic controller, we use specific pages that redirect based on state.

#### [NEW] [page.tsx](<file:///Users/timevci/Development/eggflame/app/src/app/(auth)/onboarding/user/page.tsx>)

**Step 1: User Setup**

- Checks if user is authenticated
- Checks if `user.onboardingComplete`. If yes:
  - If org is complete → `/dashboard`
  - If org incomplete → `/onboarding/organization`
- Renders `<CreatePasswordForm />`

#### [NEW] [page.tsx](<file:///Users/timevci/Development/eggflame/app/src/app/(auth)/onboarding/organization/page.tsx>)

**Step 2: Organization Setup**

- Checks if user is authenticated
- Checks `user.onboardingComplete`. If no → `/onboarding/user`
- Checks `organization.onboardingComplete`. If yes → `/dashboard`
- Renders `<CreateOrgProfileForm />`

#### [NEW] [verify-otp-form.tsx](file:///Users/timevci/Development/eggflame/app/src/components/auth/verify-otp-form.tsx)

#### [NEW] [page.tsx](<file:///Users/timevci/Development/eggflame/app/src/app/(auth)/verify-otp/page.tsx>)

Handles the OTP verification link click.

---

## File Summary

| Action | File                                                              | Purpose                        |
| ------ | ----------------------------------------------------------------- | ------------------------------ |
| NEW    | `src/lib/email.ts`                                                | Email abstraction              |
| NEW    | `src/emails/otp-email.tsx`                                        | OTP email template             |
| NEW    | `src/lib/auth/index.ts`                                           | Auth config                    |
| NEW    | `src/app/admin/organizations/new/page.tsx`                        | Admin create org page          |
| NEW    | `src/components/admin/organizations/create-organization-form.tsx` | Create org form                |
| NEW    | `src/actions/organizations.ts`                                    | Server action for org creation |
| NEW    | `src/app/(auth)/onboarding/user/page.tsx`                         | User onboarding step           |
| NEW    | `src/app/(auth)/onboarding/organization/page.tsx`                 | Org onboarding step            |
| NEW    | `src/app/(auth)/verify-otp/page.tsx`                              | OTP Verification page          |
| NEW    | `src/components/auth/create-password-form.tsx`                    | Password creation form         |
| NEW    | `src/components/auth/create-org-profile-form.tsx`                 | Org profile form               |
| NEW    | `src/components/auth/verify-otp-form.tsx`                         | OTP input form                 |

---

## Verification Plan

### Manual Testing

1. **Admin creates organization:**
   - Navigate to `/admin/organizations/new`
   - Fill form with test organization + email
   - Verify organization created in database
   - Verify user created
   - Check console/logs for OTP email

2. **User onboarding flow:**
   - Click link in OTP email (simulated)
   - Lands on `/verify-otp` -> redirects to session establishment
   - Redirects to `/onboarding/user`
   - Set password → Redirects to `/onboarding/organization`
   - Complete org profile
   - Verify redirect to `/dashboard`

3. **State Enforcement:**
   - Try accessing `/onboarding/organization` as a fresh user → Redirects to `/onboarding/user`
   - Try accessing `/dashboard` as incomplete user → Redirects to appropriate onboarding step (Handled by component logic, not global middleware yet)

### Automated Tests coverage

- `src/actions/organizations.ts`: `createOrganizationWithOwner` logic
- Email content generation tests
