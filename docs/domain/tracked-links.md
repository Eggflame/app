# Tracked links

Decisions behind the short links minted per deliverable. The app mints and repoints them; a separate service in `services/redirect/` resolves them.

## One link per deliverable, minted by entering a destination

The grain is the deliverable, enforced by a unique index on `TrackedLink.deliverableId`. A deliverable gets at most one link, ever.

Entering the destination URL **is** the minting act: there is no create-then-fill flow, so an empty-destination link cannot exist and the redirect service never has to decide what to do with one. The consequence for reporting is deliberate: a deliverable with no link row means "not tracked", which is a different statement from a link with zero clicks. Anything that aggregates click data must keep those two apart rather than coalescing a missing link to 0.

## No delete, no re-mint

There is no delete action and no way to re-mint. Once a slug is published it can be sitting in a live post, a story, or a brand's own report, and the app has no way to know; retiring the row would turn those into dead links with no audit trail of what they used to point at.

Every operational need is covered by the two things that _are_ allowed: repoint the destination, or set `expiresAt`. Both leave the slug resolvable and the row's history intact. This is also why misconfiguration is treated as a hard failure at mint time rather than something to clean up afterwards - a link committed under a broken configuration could not be withdrawn.

## Counters live on the link row

`clickCount` and `filteredClickCount` are columns on `TrackedLink`, not on `Deliverable`, even though the relation is 1:1 and putting them on the deliverable would save a collection.

The redirect service increments them on every completed redirect, at a rate unrelated to admin traffic. An expired fetch increments nothing: the counters record promotion clicks, and a 410 is not one. The expiry check is not a separate read - the atomic lookup-and-increment only matches a link whose `expiresAt` is null or still in the future, so an expired hit can never race an increment in. Keeping them on their own collection means those writes never contend with the app's own updates to `deliverable`, and the service can increment atomically without holding any opinion about the campaign schema around it. The two counters are separate rather than one net number so that filtering (bots, self-clicks) stays reversible: the raw count is never overwritten by the filtered one.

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

The one HTML response is the expired page (below), and it lives inside the same invariant: inline styles only, no script, no request to any other host, nothing set on the device. Everything else stays plain text or a bare status.

The same reasoning bans request logging inside the service: Cloud Run keeps client IPs in its own request logs, and adding application logs of IP, user agent or path would put personal data on disk where the design promises none. Startup and shutdown lines only - which is also why the service installs its own error handler rather than leaving Hono's default in place, since that one prints a stack per failing request.

## Expiry is a human decision, answered with a branded 410

`expiresAt` is set or cleared per link by an admin. There is no status field and no automatic expiry on campaign completion: whether a promotion has ended is a per-relationship call, not something the campaign lifecycle can infer. Clearing the date restores the redirect, which is why the 410 must never be cacheable - `Cache-Control: no-store` applies to it like every other response, or a cached 410 would outlive the admin's change of mind.

An expired slug gets an Eggflame-branded "this promotion has ended" page served inline from the service with status 410. Gone-with-a-page beats a bare 404 because the slug did exist and its audience is human clickers of a stale post; distinguishing "expired" from "never existed" also keeps unknown slugs unattractive to enumerate. Unknown slugs remain plain-text 404.

## The service survives a database outage instead of crash-looping

The HTTP server binds before the MongoDB client connects, and the connection is warmed in the background rather than awaited. Connecting first reads better but means a database blip during instance replacement kills the process before it ever listens, and Cloud Run then crash-loops the revision - taking the host down entirely for exactly the burst the links were minted for. Binding first degrades the same blip to `/health` staying green and lookups returning 503 until Mongo comes back.

`serverSelectionTimeoutMS` is 3 seconds rather than the driver's default 30. At the configured concurrency, 30-second waits mean an unreachable database saturates the instance with parked requests, which is indistinguishable from being down; failing fast keeps the instance answering.

## The service is schema-blind and standalone

`services/redirect/` never imports from `src/` or `generated/`. It reads the `tracked_link` collection with the native MongoDB driver and knows only the fields it needs, so the app's Prisma schema stays the single authority and the service does not have to be redeployed when unrelated models change.

That independence is physical, not conventional: the service has its own `package.json`, its own lockfile and its own nested `pnpm-workspace.yaml` (an empty `packages` list stops pnpm from walking up and installing the app instead), so it can be built and deployed without the app's toolchain. It runs its TypeScript directly under Node's type stripping rather than carrying a build step, which keeps the runtime image to the source plus three dependencies.

## No cache in front of the lookup

Each request reads the destination from Mongo. Repointing a link is an admin action taken because something is wrong with where it points, and any cache turns that into "wrong for another N seconds" with no way to flush it. The design target is a few thousand requests over fifteen minutes on one warm instance, so a per-request indexed lookup on a tiny collection is not the constraint worth optimising.

Every response carries `Cache-Control: no-store` for the same reason, one layer out: a redirect cached by a browser or an intermediary is both a stale destination and, once #176 lands, a click that never reaches the counter.
