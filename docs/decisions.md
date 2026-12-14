# Decisions

Decisions that shaped the [roadmap](roadmap.md) or the product, newest
first, with the reason for each. Decisions about how something works go in
the domain notes ([domain/](domain/)); this file is for the order of the
work and the choices behind it.

Add an entry when the plan changes: what was decided, why, and what moved.

## 2026-12-14: A release every working day

Releases v0.1.1 and v0.1.2 each held weeks of work and hundreds of
changed files, so each one was high risk. From now on the app releases
once per working day, and each issue is one pull request that a worker
can build and prove in a day.

A version milestone (`v0.1.3`, `v0.1.4`, ...) holds the 1 to 3 issues
that one release ships. The Backlog milestone and the v0.1.3 and v0.1.4
milestones were removed; their issues have no milestone again. A triage
routine runs after each release: it closes the released version's
milestone, moves what is left to the next one, splits issues bigger
than one pull request and plans the next 3 versions. An issue without a
milestone is untriaged or not planned yet. A bug that can move money
wrongly, leave money with no record or show another organization's data
gets `priority:now` and goes first.

A workflow will publish the release each night and the maintainer
approves the deploy in the `production` environment. Before that, the
release job (#705) moves the manual steps before a release into the
workflow.

## 2026-12-09: One-off data scripts that ran are deleted

The maintainer confirmed on 2026-12-09 that six one-off data scripts ran in
production, with no exact run dates, so they are deleted:
`backfill-brands-creators`, `backfill-live-brands`, `backfill-deliverables`,
`migrate-admin-org-to-platform`, `rename-creator-invoice-collection` and
`clear-verifications`. Their code stays in git history. A missing Platform
row now points to `pnpm script:seed-workspace`, which creates it. Production
runs MongoDB 8.2.x, so tests, compose and previews pin 8.2.6 (#867).

## 2026-12-09: Stay on Prisma 6 until Prisma 8 GA

Prisma ORM 6 got its last update in November 2026, Prisma 7 has no MongoDB
support, and MongoDB in Prisma 8 is Early Access on a release candidate. We
stay on Prisma 6 and patch its dependencies with pnpm overrides. A weekly
job in `upkeep.yaml` fails when an advisory reaches `prisma` or
`@prisma/*`, so such an advisory gets an override within a week; the
upkeep issue still lists every other advisory.

A one-hour trial (#861) read our schema with Prisma 8's `prisma6Schema`
source (`prisma@8.0.0-rc.42`, Mongo packages `8.0.0-rc.28`). It rejects 21 `@default` values that are not
`now()` or `auto()`, 17 `onDelete: Cascade` actions and the non-ObjectId id
of `Verification`. `@updatedAt`, `now()` and `@db.ObjectId` work. With those
removed, the contract emits. The larger cost is the client: Prisma 8 has a
new query API, no transactions on MongoDB yet, no ORM aggregates, and Better
Auth has no adapter for it. Our code calls the Prisma 6 client in about 250
places in 37 files, with 8 transactions and 15 raw commands, so the move is
a multi-week rewrite of the data layer, money paths included.

We start the move when Prisma 8.0 is GA, MongoDB leaves Early Access or has
transactions, and Better Auth supports Prisma 8 or we replace its adapter.
We start sooner if an advisory against Prisma 6 needs more than a pnpm
override. The move gets its own issue then.

## 2026-12-09: Pull request runs use 7 e2e shards

The `e2e` job of a pull request runs 7 shards, not 4, and Playwright records
a trace only when it retries a failed test, so a full pull request run uses
13 jobs instead of the about 11 that #946 planned. The merge queue still
uses 2 and `e2e-after-deploy` still uses 4. Each shard's 4-vCPU runner was
the limit (97-98% busy): the browsers used about half of it and the 4 app
servers about a third, so no change to the stack could halve the time, and
more workers per runner only added contention. Tracing every test cost about
a quarter of the CPU. The 15% spread between shards stays out of reach:
GitHub gives each job one of several CPU models, and the same 53 tests took
51 s on one and 70 s on another (#817).

## 2026-12-10: Pull request runs use at most 5 e2e shards

A pull request's `e2e` job starts at most 5 shards, not 7. With many agent
pull requests at once, the 7-shard runs filled GitHub Free's 20 concurrent
jobs: over one day, a job waited a median 3 s for a runner but 62 s at the
95th percentile, and in the busiest hour 192 of 559 jobs were pull request
e2e shards (#946). A full pull request run now takes longer, but each one
holds 2 fewer runners, so more pull requests and merge queue entries run at
once. A narrowed run, which most pull requests get, starts fewer shards
anyway.

## 2026-12-09: The merge queue runs no end-to-end tests

The merge queue no longer runs the Playwright suite. Every merge that
deploys the app runs it in full against the devserver image, as the hotfix
lane did, and a failure rolls the devserver back and blocks that commit
from production. In 40 merge-queue runs the suite never failed on code its
pull request run had passed, while its 4 shards made most of the queue's
time and held 4 of GitHub Free's 20 parallel jobs. The integration tests
and the image smoke check stay in the queue, in 2 jobs. A merge that does
not deploy the app, such as one that changes only tests or docs, gets no
full e2e run after it. Playwright keeps no retries, so a flaky test after
the deploy rolls the devserver back and bars that commit from production;
a later commit releases. This replaces the hotfix-only plan of #844.

## 2026-12-09: Integration tests run inside the e2e shards

The integration tier no longer has its own CI job, which #850 gave it. Each
e2e shard runs a quarter of it while it waits for the app image, and shard 1
also runs the image smoke check. On pull requests integration was the
slowest job, while every e2e shard sat idle for about a minute. A run now
needs 2 jobs fewer, which leaves more of GitHub Free's 20 parallel jobs to
the merge queue and to agent runs.

## 2026-12-06: Agent visibility, with creators closing the gaps

Eggflame will audit how visible a brand is in AI agents
([agent-visibility-design.md](agent-visibility-design.md)). A scan of the
market showed AI visibility tools are crowded, well funded and partly
free, so an audit alone can't be sold. What few do is the loop: audit,
creator campaigns aimed at the gaps, audit again, with the change tied to
creator posts. Only Later does that under one roof, and nobody focuses on
AI brands, Eggflame's customers.

It comes in two versions. A first, limited one, quick to build and
already useful, became step 2, right after the link tracking work and
ahead of brand analytics: existing customers try it, and what they think
decides how much follows. The full review system, which ties audits into
campaign planning, became step 6, after the campaign work in the portal
it builds on. The creator media kit moved to step 7. The design note's
open questions are settled before each version starts. An LLM writes
each brand's questions from research on its website and other material,
and they go straight into the audit, which shows them with its results,
so a first audit doesn't wait on anyone writing or reviewing questions.

## 2026-12-06: Brands see cost and clicks per creator

Brand analytics' cost per click ran into two rules: a brand sees no
per-deliverable amounts, since they would reveal the platform fee
([api.md](domain/api.md)), and click efficiency is never compared across
channels ([tracked-links.md](domain/tracked-links.md)). We decided to be
open with brands about clicks per creator, and to show cost per click
based on what the brand pays for each creator, platform fee included.

The brand sees each creator's cost in the app, as part of the campaign,
with that creator's share of the fee included. The invoice keeps its one
combined amount. Each creator's cost is their line item plus a share of
the fee in proportion to the line items, which works for a percentage fee
and a flat one alike, and the costs add up to the invoice before VAT.
Cost per click uses the same amounts. The brand never sees the creator's
own amount or the fee on its own.

A brand can now tell which creators cost relatively more, and with a
percentage fee work out the rate. That is accepted: creators are chosen on
their performance, and a campaign's results are never fully predictable,
so being open about cost and clicks per creator serves the brand better
than hiding them.

The "Cost per creator" item went into step 2, ahead of cost per click.
The rules in `api.md` and `tracked-links.md` are rewritten when those
items are built.

## 2026-12-05: A roadmap from the product plan

The product plan for the coming months became [roadmap.md](roadmap.md),
as steps without dates: link tracking and the creator dashboard, brand
analytics, contracts and legal, campaign work in the portal, and the
creator media kit, with pricing and creator selection under "Later".

Part of the plan is already built, so it is listed as done rather than as
work: tracked links with daily clicks, the creator portal with campaigns,
payouts and deadlines, and the brand portal with campaigns, the creators on
them, clicks per post over time and billing details. The basic brand
dashboard had nothing left, so it isn't a step.

Cost per click per creator was left open, since it ran into two existing
rules; settled the next day (above).
