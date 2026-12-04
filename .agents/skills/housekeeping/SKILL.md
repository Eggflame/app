---
name: housekeeping
description: Review and tidy code before finishing development work in the Eggflame app repo — simplicity, performance, unused code and dependencies, design (coupling, cohesion, DRY, KISS, YAGNI, single responsibility), money safety (cents, Stripe first, idempotency), security (roles, organization scoping, server actions, the API, the Stripe webhooks, the redirect service, secrets), one consistent look in the UI (shared components, tokens, sizes, states, wording). Run the short pass before finishing any change (before saying it's done, committing or opening a PR); run the full pass when asked for housekeeping or a cleanup: it also checks for updates, known vulnerabilities, stale suppressions and stale skills.
---

# Housekeeping

The code quality rules for this repo live here. Other docs point to this
skill instead of keeping their own.

## When

- **Short pass:** before finishing any development work: before saying it's
  done, committing, or opening a PR. Look at the change (`git diff
  origin/main`) and the code right around it, not the whole repo.
- **Full pass:** when asked for housekeeping or a cleanup. Same questions,
  over a folder, a feature or the whole repo, and then "Upkeep" below. A
  full pass over the whole repo runs the `ui-audit` skill too.

Fix what you find as part of the work when it's small and clearly better.
Something bigger or out of scope becomes an issue (see "Tracking work in
GitHub issues" in eggflame-guidelines). Don't make changes just to have
something to show: "nothing to tidy" is a fine answer.

## The questions

1. **Shortest solution.** Looking at the problem as a whole, is this the
   shortest solution that fully solves it? Could a different approach, an
   existing function in the feature or in `src/lib/`, a shared component,
   or the platform make most of the new code unnecessary?
2. **Simpler, same behaviour.** Can code be removed, merged or straightened
   without losing functionality? Fewer branches, fewer states, fewer
   layers; a few clear lines over a clever general solution.
3. **Unused things.** Is there code, a parameter, a type, a component, a
   test helper, a file, a script in `src/scripts/` or a dependency that
   nothing uses any more, including what this change made obsolete? knip
   (`pnpm lint`) finds unused files, exports and dependencies, but not an
   unused parameter, a branch that can't happen, or a prop every caller
   passes the same.
4. **Performance, cheaply.** Is there an easy win that adds no complexity:
   a database call in a loop (one query with `in` instead), a query that
   reads whole documents for one field (`select`), the same data fetched
   twice for one page, a list without a limit over something that grows,
   a Stripe call per row where one list call would do, a `"use client"`
   higher up the tree than the part that needs it, an effect that reruns
   because its inputs aren't stable? Skip anything that needs caches,
   extra state or new machinery to pay off.
5. **Design.**
   - **KISS / YAGNI:** no speculative abstractions, options or extension
     points "for later".
   - **DRY:** the same knowledge (a rule, a format, a constant) lives in one
     place. Three similar lines beat a premature helper; repeat logic that
     must change together does not. Money goes through `src/lib/money.ts`,
     dates and numbers through `src/lib/format.ts`, idempotency keys
     through `src/lib/stripe-idempotency.ts`.
   - **Single responsibility and cohesion:** each function, module and file
     does one thing, and what belongs together sits together: a domain's
     code in its `src/features/<feature>/` folder, in the file for its
     layer (`db.ts`, `stripe.ts`, `webhooks.ts`, `schema.ts`, `actions/`,
     `components/`). Pages in `src/app/` only fetch and compute; JSX lives
     in feature components. If a file grows too big, mixes layers, or new
     code has no natural home, split or move it.
   - **Coupling and abstraction:** features talk through small, clear
     interfaces; nothing reaches into another feature's `db.ts` without a
     reason. `src/lib/` imports no feature
     (`src/lib/lib-imports.test.ts`). An abstraction earns its place by
     hiding something real, not by wrapping one call. Keep restructuring
     proportional: move things because it makes the code clearer now, not
     for hypothetical needs.
6. **Money.** Does the change touch invoices, payouts, transfers, fees,
   currencies or self-billed invoices? Then check, besides the matching
   file in `docs/domain/`:
   - Amounts are integer cents; form values cross over only with `toCents`
     and `toMajor`.
   - Stripe first, then the database. A failure between the two leaves
     something a retry or the reconciler (`src/features/money-reconciler/`)
     can put right, never money moved with no record of it.
   - Every Stripe write carries a key from `stripeIdempotencyKey`, and the
     test asserts the exact key.
   - A lifecycle change (campaign, invoice, payout) keeps the gates the
     domain file describes: no payout released before what gates it, no
     void or cancel that leaves a transfer unaccounted for.
   - Fake Stripe in `tests/fakes/` behaves as real Stripe does for what
     the change relies on, at the pinned API version.
7. **Easier to work on.** Would a better name, a short comment saying _why_,
   a test for the case just fixed, or a gotcha added to a skill save the
   next person time? Do the docs (`AGENTS.md`, README, `DESIGN.md`,
   `docs/`) still match the code? Does every new test guard behaviour
   (`prune-tests` skill)?
8. **Security.** Does the code touch one of these? Then read it as someone
   who wants to misuse it would. Otherwise there is nothing to do here.
   - **Who may do what:** admins at `/admin`, brands at `/brand`, creators
     at `/creator`. Is each page behind `requireAdmin`, `requireBrand` or
     `requireCreator` (`src/lib/auth-helpers.ts`), and each action on the
     matching client in `src/lib/safe-action.ts`? Is the check on the
     server, not only a hidden button?
   - **Another organization's data:** does every brand or creator query
     take the organization or creator from the session, never from the
     input? Can a brand see another brand's campaigns or invoices, or a
     creator another creator's payouts or self-billed invoices, by
     changing an id?
   - **Server actions:** input validated by its schema, no more returned
     than the page needs (no Stripe objects, bank or tax details passed
     through whole).
   - **The public API** (`/api/v0`, `src/api/`): API key checked
     (`src/api/middleware/api-key-auth.ts`), the key's organization used
     for every query, read-only, rate limits in place.
   - **The Stripe webhooks** (`src/app/api/stripe/webhook/` and its
     `connect/` route): the signature verified before anything is read;
     handling the same event twice, or out of order, is harmless.
   - **The redirect service** (`services/redirect/`): only redirects to
     targets stored for a tracked link, never to a URL from the request.
   - **Secrets and personal data:** no secret in a `NEXT_PUBLIC_` variable
     or a client component, and none, nor a password, a token, bank or tax
     details or a creator's address, in a log line (`src/lib/logger.ts`
     redacts some; check), an error shown to the user, or an email to
     someone else.
   - **Auth:** passwords, sessions, invitations, password reset, API keys
     and rate limits (`src/lib/auth.ts`, `src/features/auth/`,
     `src/lib/rate-limit.ts`).
   - **Deploys:** the `Dockerfile`s (no secrets in the image, no env file
     baked in) and the workflows' secrets and permissions in
     `.github/workflows/`. `.gitleaks.toml` covers what the pre-push scan
     ignores; it stays narrow.

   A problem you can't fix in this change: describe it in your summary,
   so the maintainer decides where it goes.
9. **One look.** Does the change touch what a person sees (a page, a
   component, a label, an email)? Then compare it with the nearest thing
   of the same kind: another table, dialog, form or detail page.
   Otherwise there is nothing to do here.
   - **A component that exists already:** `src/components/ui/`,
     `src/components/data-table/` and `src/components/shared/`. `DESIGN.md`
     and `src/lib/component-canon-checklist.md` say which one is for what:
     `StatusBadge` for lifecycle states, `EntityHeader` for detail pages,
     `InlineEditPopover` and `FormShell` for editing, `StickyFooter`,
     `MoneyCell`, `DateCell` and `Placeholder` in tables. Does new markup
     build again what one of these does? Use the component.
   - **Colours:** the theme's tokens as Tailwind classes (`bg-primary`,
     `text-muted-foreground`, `border-input`, `text-destructive`,
     `bg-warning-tint`, `text-success`), never a hex, `oklch()` or a
     palette class (`text-gray-700`, `bg-amber-500`). The tokens are in
     `src/app/globals.css` and `DESIGN.md`. Emails use
     `src/emails/tokens.ts` instead.
   - **The same kind of thing, the same values:** radius, text size and
     weight, padding and gaps, icon size, motion (`src/lib/motion-tokens.ts`).
     `DESIGN.md` lists the scale. The value most used for that kind of
     thing is the standard, and an arbitrary value (`text-[13px]`,
     `p-[20px]`) needs a reason.
   - **States:** hover, keyboard focus, disabled and selected, as its
     neighbours have them. The focus ring is the shadcn one (`ring`); a
     control without it shows focus another way.
   - **Tables:** rows navigate with one `onRowClick` on the table; cells
     never hold links.
   - **Waiting and empty:** a page that loads shows a `Skeleton` in the
     shape of what comes (`loading.tsx`); a list with nothing in it says
     so and what to do next (`EmptyState`); a pending button says what it's
     doing.
   - **Both themes and both sizes:** does it read in light and in dark,
     and at 375px wide without sideways scrolling? A value that only suits
     one theme is a token missing.
   - **Words:** labels in sentence case, "…" as one character, and the
     terms in `docs/GLOSSARY.md`, never its banned synonyms.
   - **Results:** a mutation that worked says so in a toast; one that
     failed says what couldn't be done, then why, next to the form or in
     a toast (`src/lib/action-errors.ts`), never only in the console.

   A diff shows class names, not how they look together. When the change
   is about looks, look at it with `sandbox:shots` (`sandbox` skill), in
   both themes and both sizes.

   In the full pass, count what the components use and read the tail of
   each list, where the odd ones are:

   ```sh
   # Arbitrary values (sizes, radii, colours outside the scale)
   grep -rhoE '\b[a-z:-]*-\[[^] "]+\]' src --include='*.tsx' |
     grep -vE '^(data|aria|group|peer|has|supports)-' | sort | uniq -c | sort -rn
   # Palette colours instead of tokens (emails have their own, so not there)
   grep -rhoE '\b(bg|text|border|ring|fill|stroke)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|pink|rose|gray|slate|zinc|neutral|stone)-[0-9]{2,3}\b' \
     src --include='*.tsx' --exclude-dir=emails | sort | uniq -c | sort -rn
   # Colours written out, outside the token and email definitions
   grep -rnE '#[0-9a-fA-F]{3,8}\b|rgba?\(|hsl\(|oklch\(' src --include='*.tsx' --include='*.css' |
     grep -vE 'src/app/globals.css|src/emails/'
   # Radii, text sizes, icon sizes
   for p in 'rounded(-[a-z0-9]+)?' 'text-(xs|sm|base|lg|[0-9]?xl)' 'size-[0-9.]+|h-[0-9.]+ w-[0-9.]+'; do
     echo "== $p"; grep -rhoE "\b($p)\b" src --include='*.tsx' | sort | uniq -c | sort -rn
   done
   ```

   Look at where a value is used before changing it: some are meant (a
   round avatar, a chart colour). Bring a stray one in line as part of
   the pass. Moving a whole kind of value to a token, or anything that
   changes how a screen looks at a glance, is an issue, for the maintainer
   to look at first.

## Upkeep

Only in the full pass, and always for the whole repo, even when the pass
is about one folder: these checks need the network and aren't about one
piece of code.

1. **Updates.** Dependabot (`.github/dependabot.yml`) opens grouped PRs
   once a month for npm (the root and `services/redirect/`), the actions
   and the Docker base images. What it leaves out is checked here:
   - Open Dependabot PRs: `gh pr list --author app/dependabot`. Is one
     red or waiting? Find out why.
   - Major versions: `pnpm outdated </dev/null`, at the root and in
     `services/redirect/`. Each major gets its own issue, unless one is
     open already. Prisma 7 waits for a MongoDB driver adapter (the
     comment in `dependabot.yml`).
   - `stripe`: an update comes with the fake updated, and a new API
     version with `src/config/stripe-api-version.ts`, the fake and the
     fixtures moved together.
   - Better Auth: `better-auth` and `@better-auth/api-key` are pinned to
     the same exact version; move them together.
   - Node: `.node-version` and the `Dockerfile`s change their major
     together; `@types/node` follows that version, not the newest.
   - An update also moves what the package itself depends on, so run all
     the checks under "Checks" even for a patch.
2. **Known vulnerabilities.** `pnpm audit --prod </dev/null` (at the root
   and in `services/redirect/`; CI doesn't run it) and the open
   Dependabot alerts:

   ```sh
   gh api 'repos/Eggflame/app/dependabot/alerts?state=open' --jq '.[] |
     "\(.security_advisory.severity)  \(.dependency.package.name)  \(.security_advisory.summary)"'
   ```

   Fix each one by updating. One that can't be fixed yet gets an issue that
   says why.
3. **Suppressions.** Is every `biome-ignore`, `@ts-expect-error`, override
   in `biome.json`, `ignore*` entry in `knip.json`, exception in
   `src/lib/component-canon.ts` and skipped test (`.skip`, `.fixme`) still
   needed? Take it out and run the checks: if they pass, it stays out.
4. **Skills.** Is every gotcha in `.agents/skills/` and `AGENTS.md` still
   true? Does the file, function, command or setting it names still exist?
   Fix or remove the ones that aren't, and merge the ones that say the
   same thing.
5. **One-off scripts.** Is each `script:*` in `package.json` still needed,
   or has it run everywhere it had to (a backfill, a rename)? Ask the
   maintainer before removing one: only they know whether production has
   run it.
6. **The repo.** Close issues whose work is done. Delete branches that are
   merged (`git branch -r --merged origin/main`).

## Checks

`AGENTS.md` ("Commands") has them all. At least `pnpm verify`; and the
ones for what you touched: `pnpm test:e2e` (or the specs in `tests/e2e/`
for the pages you changed) for UI and flows, `pnpm test:contract` when
the fake Stripe or the Stripe calls changed (it needs
`STRIPE_CONTRACT_SECRET_KEY`, a key for a separate Stripe sandbox; without
one, say it didn't run), `pnpm build` for config and
routing, and `pnpm typecheck` and `pnpm test` inside `services/redirect/`
for the redirect service. CI runs all but the contract tests.

## Report

In the summary of the work, say in a line or two what housekeeping changed,
or that it found nothing. Mention anything left for later with its issue.
After a full pass, also say what upkeep found: what was updated, what is
waiting for a major version, and which alerts are open. And say which
differences in the UI's look were brought in line and which are left.
