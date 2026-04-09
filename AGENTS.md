## Docs

When adding or changing a feature, update the relevant file(s) in `docs/features/` to reflect the new behaviour. If no matching doc exists, create one. Keep docs accurate and concise — focus on architecture decisions and non-obvious behaviour, not line-by-line descriptions.

For full architecture and feature details, refer to:

- **Auth & route guards**: [`docs/features/auth.md`](docs/features/auth.md)
- **REST API**: [`docs/features/api.md`](docs/features/api.md) · [`docs/tech-stack/api.md`](docs/tech-stack/api.md)
- **Server actions**: [`docs/tech-stack/server-actions.md`](docs/tech-stack/server-actions.md)
- **Forms**: [`docs/tech-stack/forms.md`](docs/tech-stack/forms.md)
- **Database**: [`docs/tech-stack/database.md`](docs/tech-stack/database.md)
- **Creator onboarding**: [`docs/features/creator-onboarding.md`](docs/features/creator-onboarding.md)

## Key Config

- Always use pnpm
- Path aliases: `@/*` → `./src/*`, `@/generated/*` → `./generated/*`
- Biome: 2-space indent, unused imports are errors, relaxed a11y for `src/components/ui/**`
- Prisma config: `prisma.config.ts` (TypeScript-based). Use `db:push` (not migrations)
- Email: Scaleway SDK in prod, logger mock in dev. Templates in `src/emails/`
- Always use `logger` (from `src/lib/logger.ts`) instead of `console.log`
- Features live in `src/features/`. Each feature has `db.ts`, `actions/`, `schemas/`, `components/` — follow this structure when adding or updating a feature
