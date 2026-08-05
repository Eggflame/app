# Tracked links

Decisions behind the short links minted per deliverable. The redirect service that resolves them is a separate deployment and does not exist yet; this app only mints and repoints.

## One link per deliverable, minted by entering a destination

The grain is the deliverable, enforced by a unique index on `TrackedLink.deliverableId`. A deliverable gets at most one link, ever.

Entering the destination URL **is** the minting act: there is no create-then-fill flow, so an empty-destination link cannot exist and the redirect service never has to decide what to do with one. The consequence for reporting is deliberate: a deliverable with no link row means "not tracked", which is a different statement from a link with zero clicks. Anything that aggregates click data must keep those two apart rather than coalescing a missing link to 0.

## No delete, no re-mint

There is no delete action and no way to re-mint. Once a slug is published it can be sitting in a live post, a story, or a brand's own report, and the app has no way to know; retiring the row would turn those into dead links with no audit trail of what they used to point at.

Every operational need is covered by the two things that _are_ allowed: repoint the destination, or set `expiresAt`. Both leave the slug resolvable and the row's history intact. This is also why misconfiguration is treated as a hard failure at mint time rather than something to clean up afterwards - a link committed under a broken configuration could not be withdrawn.

## Counters live on the link row

`clickCount` and `filteredClickCount` are columns on `TrackedLink`, not on `Deliverable`, even though the relation is 1:1 and putting them on the deliverable would save a collection.

The redirect service increments them on every hit, at a rate unrelated to admin traffic. Keeping them on their own collection means those writes never contend with the app's own updates to `deliverable`, and the service can increment atomically without holding any opinion about the campaign schema around it. The two counters are separate rather than one net number so that filtering (bots, self-clicks) stays reversible: the raw count is never overwritten by the filtered one.

## Slugs are random and never chosen

Slugs are 8 characters from a 31-character alphabet: lowercase alphanumerics with the vowels removed, so a generated slug cannot accidentally spell a word. They are random rather than derived from the deliverable, which means the only authority on whether a slug is free is the unique index; a collision comes back as a P2002 and is retried with a fresh slug rather than pre-checked with a read.

**No vanity slugs, ever.** Letting an admin choose the string would make slugs guessable and enumerable, put brand-meaningful text in a URL that outlives the campaign, and create a namespace to argue about. Randomness is the feature.

`health`, `favicon.ico`, and `robots.txt` are reserved. None of them can be produced by the generator today - they contain vowels and dots - but the check exists so that shortening the slug or widening the alphabet later stays a safe change rather than a silent collision with the redirect service's own routes.

## The base URL is configuration, never a constant

Short URLs are built from `SHORT_LINK_BASE_URL`, read at call time. The redirect service lives on its own hostname (`https://go.eggflame.com` in production), which is not the app's origin and differs per environment, so the same build has to be able to render different bases. Nothing about a short link is derived from the incoming request.

No hostname is simulated locally. In dev and in the e2e sandbox the base is a loopback port that nothing is listening on yet: minted URLs are copyable and assertable, and they will resolve once the redirect service binds that port.
