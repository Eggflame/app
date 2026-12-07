# Security policy

Eggflame moves real money through Stripe. We take reports seriously.

## Report a vulnerability

Do not open a public issue. Report it privately through
[GitHub private vulnerability reporting](https://github.com/Eggflame/app/security/advisories/new).

Tell us what you found, how to reproduce it, and what an attacker could do with it.

## Scope

In scope: this repository, the app at `app.eggflame.com`, and the short link redirect service in `services/redirect/`.

Do not test against production data or real Stripe accounts. Run the app locally: `pnpm install`, `pnpm db:generate`, then `pnpm sandbox start`. The sandbox seeds fake data and fakes Stripe.
