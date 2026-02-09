---
phase: 1
status: in-progress
---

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

```typescript
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { admin, organization } from "better-auth/plugins";
```

**Key Features:**

- Prisma adapter with MongoDB provider
- Email/password authentication
- Admin plugin for user management
- Organization plugin for brand/creator entities
- Custom role field (admin, brand, creator)
- Rate limiting (10 requests/minute)
- 7-day session expiry

### Client Configuration

**File:** [`src/lib/auth/client.ts`](../../src/lib/auth/client.ts)

React hooks for authentication:

- `signIn`
- `signUp`
- `signOut`
- `useSession`
- `getSession`

### API Routes

**File:** [`src/app/api/auth/[...all]/route.ts`](../../src/app/api/auth/[...all]/route.ts)

All auth endpoints available at `/api/auth/*`

## User Roles

| Role      | Description      | Registration      |
| --------- | ---------------- | ----------------- |
| `admin`   | Eggflame staff   | Manual/Seed only  |
| `brand`   | Company accounts | Hidden signup URL |
| `creator` | Content creators | Invite-only       |

## Database Schema

**Models:** User, Session, Account, Verification

See [`prisma/schema.prisma`](../../prisma/schema.prisma) for full schema.

## Environment Variables

```bash
BETTER_AUTH_SECRET=your-secret-key
BETTER_AUTH_URL=http://localhost:3000
```

## What's Done

- [x] BetterAuth setup with Prisma adapter
- [x] Admin plugin configuration
- [x] Organization plugin configuration
- [x] API routes
- [x] Client hooks
- [x] Database schema

## What's Pending

- [ ] UI components (login, signup forms)
- [ ] Invite system for creators
- [ ] Hidden brand signup page
- [ ] Onboarding flows
- [ ] Email verification setup
