# Tracked links

Decisions behind the short links minted per deliverable. The app mints and repoints them; a separate service in `services/redirect/` resolves them.

## One link per deliverable, minted from a destination

The grain is the deliverable, enforced by a unique index on `TrackedLink.deliverableId`. A deliverable gets at most one link at any time.

A link is minted only together with its destination: there is no create-then-fill flow, so an empty-destination link cannot exist and the redirect service never has to decide what to do with one. The consequence for reporting is deliberate: a deliverable with no link row means "not tracked", which is a different statement from a link with zero clicks. Anything that aggregates click data must keep those two apart rather than coalescing a missing link to 0.

A destination comes from one of two places:

- **The campaign destination** (`Campaign.destinationUrl`, optional). An admin sets it on the campaign edit form (the draft form, or the field above the brief on a non-draft campaign). Every save of a campaign that has a destination mints a link to it for each deliverable of the campaign that has none (`mintMissingCampaignTrackedLinks` in `src/features/deliverables/campaign-links.ts`). So setting the destination links every deliverable at once, and a deliverable added later, by a line item added to a draft, gets its link in the save that adds it. A campaign with no destination mints nothing.
- **A hand mint.** An admin enters a destination on one deliverable's tracked link card. This is how a deliverable of a campaign without a destination gets a link, and it still works on any campaign.

Minting from the campaign destination follows the hand-mint rules: the same random slug and collision retry, the base URL checked before the campaign is written, and nothing minted while the campaign is cancelled or archived. A deliverable that already has a link keeps it, with its slug, destination and clicks. Changing or clearing the campaign destination later changes no existing link: links keep the destination they were minted with, and only a deliverable with no link gets the new one. Because every save tops up, a link an admin deletes on a campaign with a destination comes back, with a new slug, on the next save of the campaign. A campaign with a destination tracks every deliverable.

Two saves at once can both read a deliverable as unlinked. The unique index lets one mint win; the other gets a P2002 on the deliverable index and treats it as done, so a retry or a second save never makes a second link and never fails.

Activation also creates a deliverable for a legacy line item that has none (`ensureDeliverablesForCampaign`). That deliverable gets its link on the next save of the campaign, not during activation, so activation never fails on a mint after the invoice is finalized.

Line item deletion on a draft takes the deliverable, and with it the link, through the cascade on `deliverableId`.

## Deleting a link removes the row

An admin can delete a deliverable's link from the tracked link card, behind a confirm dialog. The dialog warns that the short link stops working right away and that all click tracking for it is deleted. Deletion is a hard delete of the `TrackedLink` row. The click counters live on that row, so they go with it. There is no soft delete, no audit event and no history of deleted links.

After a delete the deliverable is "not tracked" again: the campaign table and the public API show no link and no clicks for it, and the redirect service answers the old slug with its plain 404 like any unknown slug. The admin can then mint a new link. It gets a new random slug, never the old one handed back. The old slug is not kept on a reserved list, but with 31^8 possible slugs a random repeat is negligible. The unique index still keeps one link per deliverable at any time.

Misconfiguration at mint time is still a hard failure, because a link minted under a broken configuration goes to creators before anyone notices. The difference is that the mistake is now recoverable: delete the link and mint a new one.

Links do not expire. An earlier version let an admin set an expiry date, but expiry only existed as a stand-in for deletion, and it looked like the same control as editing the destination. Some `tracked_link` rows can still carry an `expiresAt` value from that version. Nothing reads it: the service matches on the slug alone, so such a link redirects like any other.

## Counters live on the link row

`clickCount` and `filteredClickCount` are columns on `TrackedLink`, not on `Deliverable`, even though the relation is 1:1 and putting them on the deliverable would save a collection.

The redirect service increments them on every completed redirect, at a rate unrelated to admin traffic. The lookup and the increment are one atomic operation on the slug, so a miss increments nothing and no read can race an increment. Keeping them on their own collection means those writes never contend with the app's own updates to `deliverable`, and the service can increment atomically without holding any opinion about the campaign schema around it. The two counters are separate rather than one net number so that filtering (bots, self-clicks) stays reversible: the raw count is never overwritten by the filtered one.

## One document per link per day

Every counted redirect also counts the click in one `TrackedLinkDailyClicks` document in the `tracked_link_daily_clicks` collection. There is one document per link per UTC day. It holds the link reference, the day (UTC midnight), a `clickCount` and a `filteredClickCount`. The two counters mirror the ones on the link row, so a link's day documents sum to its counters. Nothing else is stored: no IP, no user agent, no referrer.

The redirect service upserts the day document in the same request as the counter increment, with one atomic `$inc`. The first click of a day creates the document; a flagged click increments `filteredClickCount` by 0, so both fields always exist. If two first clicks of a day race, the unique index rejects one upsert and the service retries it once. If the upsert still fails, the service logs one line with the slug and the error and still redirects. A lost day increment costs a point on a future chart; a failed redirect costs the visitor.

Only the daily clicks charts read this collection: the chart on the admin deliverable page, the stacked chart on the brand campaign page and the click sparklines on brand Home. They read only `filteredClickCount`. Every other admin and API read uses the counters on the link row, which stay the authority for every total shown. Deleting a link or resetting its clicks removes its day documents in the same transaction, so the documents never outlive or disagree with a reset. The unique index on the link reference and the day serves those charts.

One document per click was rejected: a popular post would grow without bound, and a chart would need an aggregation over every click instead of a plain lookup of one row per day. A list on the link document was rejected too: the link row is loaded on every campaign and deliverable read, and a growing list would make every one of those reads heavier. Day documents keep the rows per link bounded by the link's age in days.

## Reading the counters goes through one accessor

Admin surfaces read clicks only through `deliverableClicks` in `src/features/deliverables/tracked-link-clicks.ts`. It shows the filtered count and derives the excluded-as-bots count as `clickCount - filteredClickCount`; the raw total is never displayed on its own. A deliverable without a link row renders "not tracked", never zero. Campaign-level totals are sums of the per-deliverable filtered counts, computed in code: no aggregation pipeline, no counters elsewhere, no rollups.

Two rules bind every current and future consumer. Unfiltered counts never leave admin surfaces. And click efficiency is never compared across channels (no cross-channel CPC ranking anywhere): the residual scanner bias the filter cannot remove is systematic per channel, so cross-channel comparisons would be comparing measurement error, not performance.

## Slugs are random and never chosen

Slugs are 8 characters from a 31-character alphabet: lowercase alphanumerics with the vowels removed, so a generated slug cannot accidentally spell a word. They are random rather than derived from the deliverable, which means the only authority on whether a slug is free is the unique index; a collision comes back as a P2002 and is retried with a fresh slug rather than pre-checked with a read.

**No vanity slugs, ever.** Letting an admin choose the string would make slugs guessable and enumerable, put brand-meaningful text in a URL that outlives the campaign, and create a namespace to argue about. Randomness is the feature.

`health`, `favicon.ico`, and `robots.txt` are reserved. None of them can be produced by the generator today - they contain vowels and dots - but the check exists so that shortening the slug or widening the alphabet later stays a safe change rather than a silent collision with the redirect service's own routes.

## The base URL is configuration, never a constant

Short URLs are built from `SHORT_LINK_BASE_URL`, read at call time. The redirect service lives on its own hostname (`https://go.eggflame.com` in production), which is not the app's origin and differs per environment, so the same build has to be able to render different bases. Nothing about a short link is derived from the incoming request.

No hostname is simulated locally. In dev and in the e2e sandbox the base is a loopback port that the redirect service binds, so minted URLs resolve without pretending to be a domain. It is deliberately never the app's own port: the app answers an unrouted path with a scripted HTML 404, which is exactly the response the privacy invariant below forbids, so pointing the base at the app would make dev look like it works while modelling the wrong thing. The service has to be running for a dev short link to resolve; if it is not, the URL is still copyable and the failure is a connection refused rather than a misleading page.

## Nothing the redirect service serves may touch the visitor's device

Every response is script-free and cookie-free: no `Set-Cookie`, no script, no beacon, no external asset, ever. This is the load-bearing invariant of the whole click-tracking design (see #172) - it is what keeps short links outside ePrivacy consent territory, and it is why nothing that sets cookies may front the host. The service's own unit suite asserts it on every response path rather than only on the redirect, because the cheap way to break it is a 404 page or a favicon handler, not the 302.

The service serves no HTML at all. Every response is plain text or a bare status, and an unknown slug gets a plain-text 404.

The same reasoning bans request logging inside the service: Cloud Run keeps client IPs in its own request logs, and adding application logs of IP, user agent or path would put personal data on disk where the design promises none. Startup and shutdown lines only - which is also why the service installs its own error handler rather than leaving Hono's default in place, since that one prints a stack per failing request.

## The service survives a database outage instead of crash-looping

The HTTP server binds before the MongoDB client connects, and the connection is warmed in the background rather than awaited. Connecting first reads better but means a database blip during instance replacement kills the process before it ever listens, and Cloud Run then crash-loops the revision - taking the host down entirely for exactly the burst the links were minted for. Binding first degrades the same blip to `/health` staying green and lookups returning 503 until Mongo comes back.

`serverSelectionTimeoutMS` is 3 seconds rather than the driver's default 30. At the configured concurrency, 30-second waits mean an unreachable database saturates the instance with parked requests, which is indistinguishable from being down; failing fast keeps the instance answering.

## The service is schema-blind and standalone

`services/redirect/` never imports from `src/` or `generated/`. It reads the `tracked_link` collection and upserts the `tracked_link_daily_clicks` collection with the native MongoDB driver and knows only the fields it needs, so the app's Prisma schema stays the single authority and the service does not have to be redeployed when unrelated models change.

That independence is physical, not conventional: the service has its own `package.json`, its own lockfile and its own nested `pnpm-workspace.yaml` (an empty `packages` list stops pnpm from walking up and installing the app instead), so it can be built and deployed without the app's toolchain. It runs its TypeScript directly under Node's type stripping rather than carrying a build step, which keeps the runtime image to the source plus three dependencies.

## No cache in front of the lookup

Each request reads the destination from Mongo. Repointing a link is an admin action taken because something is wrong with where it points, and any cache turns that into "wrong for another N seconds" with no way to flush it. The design target is a few thousand requests over fifteen minutes on one warm instance, so a per-request indexed lookup on a tiny collection is not the constraint worth optimising.

Every response carries `Cache-Control: no-store` for the same reason, one layer out: a redirect cached by a browser or an intermediary is both a stale destination and, once #176 lands, a click that never reaches the counter.
