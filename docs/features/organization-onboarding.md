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
    System->>NewUser: /onboarding (Traffic Controller)
    NewUser->>System: Complete Stepper (Password, Profile, etc.)
    System->>NewUser: Redirect to /dashboard
```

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

#### [NEW] [page.tsx](file:///Users/timevci/Development/eggflame/app/src/app/admin/brands/new/page.tsx)

#### [NEW] [page.tsx](file:///Users/timevci/Development/eggflame/app/src/app/admin/creators/new/page.tsx)

#### [NEW] [create-organization-form.tsx](file:///Users/timevci/Development/eggflame/app/src/features/organizations/components/admin/organizations/create-organization-form.tsx)

Admin form to create new organizations. Inputs:

- Organization Name
- Slug (auto-generated)
- Type (Brand/Creator)
- Owner Name
- Owner Email

### Server Actions

#### [NEW] [index.ts](file:///Users/timevci/Development/eggflame/app/src/features/organizations/actions/admin/index.ts)

`adminCreateOrganizationAction` action:

1. Creates Organization
2. Creates User (role: user)
3. Adds User to Org (role: owner)
4. Sends OTP for initial sign-in

### Onboarding Flow

We use a single traffic controller page that renders specific steppers based on the organization type.

#### [NEW] [page.tsx](<file:///Users/timevci/Development/eggflame/app/src/app/(auth)/onboarding/page.tsx>)

**Traffic Controller**

- Checks if user is authenticated
- Checks if `organization.onboardingComplete`. If yes → `/dashboard`
- Renders stepper based on organization type (e.g., `<CreatorOnboardingStepper />`)

#### [NEW] [creator-onboarding-stepper.tsx](file:///Users/timevci/Development/eggflame/app/src/features/creators/components/onboarding/creator-onboarding-stepper.tsx)

Handles multi-step onboarding for creators (User setup, Stripe connect, profile details).

#### [NEW] [verify-otp-form.tsx](file:///Users/timevci/Development/eggflame/app/src/features/auth/components/ui/verify-otp-form.tsx)

#### [NEW] [page.tsx](<file:///Users/timevci/Development/eggflame/app/src/app/(auth)/verify-otp/page.tsx>)

Handles the OTP verification link click.

---

## File Summary

| Action | File                                                                                     | Purpose                        |
| ------ | ---------------------------------------------------------------------------------------- | ------------------------------ |
| NEW    | `src/lib/email.ts`                                                                       | Email abstraction              |
| NEW    | `src/emails/otp-email.tsx`                                                               | OTP email template             |
| NEW    | `src/lib/auth/index.ts`                                                                  | Auth config                    |
| NEW    | `src/app/admin/brands/new/page.tsx`                                                      | Admin create brand page        |
| NEW    | `src/app/admin/creators/new/page.tsx`                                                    | Admin create creator page      |
| NEW    | `src/features/organizations/components/admin/organizations/create-organization-form.tsx` | Create org form                |
| NEW    | `src/features/organizations/actions/admin/index.ts`                                      | Server action for org creation |
| NEW    | `src/app/(auth)/onboarding/page.tsx`                                                     | Traffic controller             |
| NEW    | `src/features/creators/components/onboarding/creator-onboarding-stepper.tsx`             | Creator onboarding stepper     |
| NEW    | `src/app/(auth)/verify-otp/page.tsx`                                                     | OTP Verification page          |
| NEW    | `src/features/auth/components/ui/create-password-form.tsx`                               | Password creation form         |
| NEW    | `src/features/auth/components/ui/create-org-profile-form.tsx`                            | Org profile form               |
| NEW    | `src/features/auth/components/ui/verify-otp-form.tsx`                                    | OTP input form                 |

---

## Verification Plan

### Manual Testing

1. **Admin creates organization:**
   - Navigate to `/admin/brands/new` or `/admin/creators/new`
   - Fill form with test organization + email
   - Verify organization created in database
   - Verify user created
   - Check console/logs for OTP email

2. **User onboarding flow:**
   - Click link in OTP email (simulated)
   - Lands on `/verify-otp` -> redirects to session establishment
   - Redirects to `/onboarding`
   - Complete stepper steps (Password, Profile, Stripe)
   - Verify redirect to `/dashboard`

3. **State Enforcement:**
   - Try accessing `/dashboard` as incomplete user → Redirects to appropriate onboarding step (Handled by global middleware or dashboard layout)

### Automated Tests coverage

- `src/features/organizations/actions/admin/index.ts`: `adminCreateOrganizationAction` logic
- Email content generation tests
