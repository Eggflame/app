# AGENTS.md

This file provides guidance to AI coding assistants when working with code in this repository.

## 1. Project Overview

Eggflame is a marketing agency platform for influencer marketing campaigns. It connects brands with content creators to run structured marketing campaigns. Three user types: **Brands** (companies), **Creators** (invite-only content creators), and **Admins** (Eggflame staff).

## 2. Guidelines (Non-Negotiable)

### 2.1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:

- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

### 2.2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.
- Never use unnecessary comments.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

### 2.3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:

- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:

- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

### 2.4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:

- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:

```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

### 2.5. Feature Workflow

**Documentation drives development.**

- **Docs First**: Before creating a feature/improvement, always create a md file in `docs/features`.
- **Branch Naming**: Use the name of this file in the git branch name like `feat/{slug}`.
- **Git Commit**: After finishing a task, always immediately do a git commit (unless requesting review). NEVER push. The user will review and push.

## 3. Tech Stack & Rules

### 3.1. Core Tech Stack

- **Next.js 16** with App Router, React 19, React Compiler enabled, standalone output mode.
- **TypeScript** with strict mode.
- **MongoDB** via Prisma ORM (client generated to `./generated/prisma/`).
- **BetterAuth** for authentication (email/password, admin plugin, organization plugin).
- **Tailwind CSS v4** with Shadcn UI (radix-vega style, Lucide icons).
- **Biome** for linting and formatting.
- **Vitest** for testing.

### 3.2. Tech-Specific Rules

#### Next.js & React

- **Server Components Default**: Assume all components are Server Components unless `useState`, `useEffect`, or browser-only APIs are needed. Add `"use client"` at the top only when necessary.
- **Async Params**: In Next.js 15+, `params` and `searchParams` in pages/layouts are promises. Always `await` them before access (e.g., `const { slug } = await params;`).
- **Function Components**: Prefer `function Name() {}` over `const Name = () => {}` for pages and layouts with default export.
- **Named Exports**: Use named exports for components, hooks, and utilities.
- **Server Actions**: Use `next-safe-action` for server actions and always use zod validation for input. Use `useAction` or `useOptimisticAction` for client-side actions depending on the use case.

#### Tailwind CSS & UI

- **Styling**: Use Tailwind utility classes.
- **Class Merging**: Always use `cn()` from `@/lib/utils` when merging classes, especially for reusable components accepting `className` props.
- **Shadcn UI**: Follow the existing pattern (radix-vega style). Do not modify `src/components/ui` directly if possible; use the CLI defaults or match existing style.

#### Forms

- **Modern Pattern**: Do NOT use the old shadcn Form component. Instead use the new pattern of Fields combined with `react-hook-form`.
- **Reference**: See `src/components/auth/login-form.tsx` as reference.

#### Validation (Zod)

- **Modern Types**: Use top-level Zod namespace types instead of string refinements.
- **Examples**: Instead of `z.string().email()`, use `z.email()`.
- **Supported Types**: `z.email()`, `z.uuid()`, `z.url()`, `z.emoji()`, `z.base64()`, `z.nanoid()`, `z.cuid()`, `z.cuid2()`, `z.ulid()`, `z.ipv4()`, `z.ipv6()`, `z.cidrv4()`, `z.cidrv6()`.
- **ISO Types**: `z.iso.date()`, `z.iso.time()`, `z.iso.datetime()`, `z.iso.duration()`.

#### Database (Prisma)

- **Schema Changes**: After editing `schema.prisma`, run `pnpm db:generate`.
- **Migrations**: Use `pnpm db:push` for local development with MongoDB.
- **IDs**: Use `@id @map("_id") @db.ObjectId` for all model IDs.

#### Authentication (BetterAuth)

- **Server-Side**: Use `auth.api` or `from "@/lib/auth"` for server-side checks.
- **Client-Side**: Use `authClient` from `@/lib/auth` for client-side hooks (`useSession`, `signIn`, `signOut`).
- **Users & Orgs**: Users cannot create organizations freely. `activeOrganizationId` in session tracks context.
- **CRUD Operations**: When doing CRUD on users, organizations, members and anything related to auth, always use `better-auth`'s built-in helpers. Unless absolutely necessary, never use prisma directly.

#### Code Organization

### 3.3. Key Directories & Aliases

- `@/*` → `./src/*`
- `@/generated/*` → `./generated/*`

- `src/app/`: Next.js App Router.
- `src/components/ui/`: Shadcn UI components.
- `src/lib/`: Core utilities (`auth/server.ts`, `auth/client.ts`, `prisma.ts`, `utils.ts`).
- `generated/prisma/`: Generated Prisma client.

## 4. Environment & Commands

### 4.1. Commands

```bash
pnpm dev              # Start Next.js dev server
pnpm build            # Production build
pnpm lint             # Biome check & format
pnpm format           # Biome format (auto-fix)
pnpm db:generate      # Generate Prisma client
pnpm db:push          # Push schema to MongoDB
pnpm test             # Run tests (Vitest)
```

### 4.2. Docker

```bash
docker compose up -d       # Start app + MongoDB
docker compose down -v     # Stop and remove volumes
```

### 4.3. Environment Variables

- `DATABASE_URL`: MongoDB connection string (include `replicaSet=rs0&directConnection=true`).
- `BETTER_AUTH_SECRET`: Auth secret.
- `BETTER_AUTH_URL`: App URL.

**Note**: For Prisma CLI locally, use `localhost`; inside Docker use `mongo`.
