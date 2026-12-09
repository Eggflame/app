# Roadmap

The order of the work. Why it is in this order, and when that changed, is
in [decisions.md](decisions.md). Concrete work is tracked in GitHub issues;
an item that has one shows its number.

Where we are (2026-12-05): the admin console, the creator portal and the
brand portal are in use, with tracked links and daily click charts. Next are
step 1 (links minted without an admin, and the creator portal showing what
a creator needs to do next) and step 2, a first agent visibility audit for
existing customers.

Finished items are kept to one line, with the PRs where the details are.
How things work is in the domain notes in [domain/](domain/), what is
still being designed in [agent-visibility-design.md](agent-visibility-design.md),
the product in [PRODUCT.md](PRODUCT.md) and the words in [GLOSSARY.md](GLOSSARY.md).

## Done

- [x] **Tracked links:** one short link per deliverable on
      `go.eggflame.com`, minted by an admin entering the destination,
      deleted and minted again, with total and daily bot-filtered clicks
      (#183, #394, #395, #396, #420;
      [tracked-links.md](domain/tracked-links.md)).
- [x] **Creator portal:** invitation, onboarding with Stripe Connect and
      the self-billing agreement, Campaigns, Payouts and Settings, and
      deliverable deadlines (#335, #336, #337, #457, #600).
- [x] **Brand portal:** Home, Campaigns with each campaign's posts and
      creators, a stacked daily clicks chart per post, Invoices, and
      billing details the brand edits (#444, #457).
- [x] **Accounts and teams** for brand and creator users (#458, #459).

## 1. Link tracking and the creator dashboard

- [ ] **Links minted automatically.** Every deliverable gets its short link
      without an admin minting it. The destination comes from the brand:
      one general link for the campaign, or a link of its own for a
      deliverable when the brand wants to track that one separately. A
      deliverable without a destination stays "not tracked"
      ([tracked-links.md](domain/tracked-links.md#one-link-per-deliverable-minted-by-entering-a-destination)
      says why an empty link can't exist).
- [ ] **Creators see their links.** The short link to use for each
      deliverable, with its filtered clicks, in the creator's Campaigns.
- [ ] **What's next on creator Home.** Upcoming payouts and the nearest
      deliverable deadlines at a glance, rather than only in Campaigns and
      Payouts.

## 2. Agent visibility: a first version

A first, limited version that is quick to build and already useful, for
existing customers to try. Whether they find it worth having decides how
much of step 6 follows
([agent-visibility-design.md](agent-visibility-design.md#two-versions)).

- [ ] **Questions per brand.** An LLM researches the brand, from its
      website and, where needed, other material such as its docs or a
      brief, and writes the questions its buyers would ask an AI agent. They go
      straight into the audit, without review, and are shown with its
      results, so anyone reading an audit sees what was asked.
- [ ] **Run an audit.** On demand, an admin asks a few agents each question
      several times, through their APIs, and keeps the answers: whether
      the brand is mentioned, how it's described, which competitors are
      named and which sources are cited.
- [ ] **The report for the brand.** The audit's results in the brand
      portal, for the existing customers trying it, with what they think of
      it asked for.

## 3. Brand analytics

- [ ] **Cost per creator.** The brand's campaign page, and the API, show
      what the brand pays for each creator, with that creator's share of
      the platform fee included: their line item plus its share of the
      fee, in proportion to the line items, so the costs add up to the
      invoice before VAT. The brand never sees the creator's own amount or
      the fee on its own. The Stripe invoice keeps its one combined
      amount ([campaigns.md](domain/campaigns.md#draft-invoice)). The rule
      in [api.md](domain/api.md#money-visibility-follows-todays-boundary)
      that this replaces is rewritten in the same PR (decided on
      2026-12-06).
- [ ] **Cost per click per creator.** While a campaign runs, each
      creator's clicks and cost per click, side by side: the cost per
      creator above divided by the filtered clicks of their posts. The
      rule in
      [tracked-links.md](domain/tracked-links.md#reading-the-counters-goes-through-one-accessor)
      against comparing click efficiency across channels is rewritten in
      the same PR.

## 4. Contracts and legal

The self-billing agreement creators accept at onboarding stays as it is.

- [ ] **Terms and conditions at sign-up.** Brands and creators accept the
      terms when they join the portal, with the version and the time kept.
- [ ] **A standard campaign agreement.** One legal template for campaigns,
      which both the brand and the creator accept before the campaign is
      activated. Activation waits for every acceptance.

## 5. Campaign work in the portal

The back and forth about a deliverable moves from email into the portal.

- [ ] **Drafts from the creator.** The creator uploads draft copy or a link
      to a draft for each deliverable.
- [ ] **Brand approval and revision requests.** The brand approves a draft
      or asks for changes.
- [ ] **Comments per deliverable,** for the brand, the creator and admins.
- [ ] **Approval unlocks the payout.** Sign-off already gates payout
      release ([billing.md](domain/billing.md)); the brand's approval
      becomes what leads to it.
- [ ] **Email notifications.** A deadline coming up, a payout scheduled, a
      draft waiting for approval, a deliverable published. Today there are
      only in-app notifications for admins.

## 6. Agent visibility: the review system

The full review system, once the first version has proved itself, tied
into campaign planning so the audit decides what the creators make
([agent-visibility-design.md](agent-visibility-design.md)).

- [ ] **Audits over time.** Audits run again on a schedule, and the
      brand's results compared between runs.
- [ ] **Campaigns planned from the gaps.** The questions where the brand is
      missing or described wrongly become a campaign's targets, and each
      deliverable's brief names the questions it targets.
- [ ] **Proof per creator post.** A change in answers tied to the creator
      posts behind it, starting with answers that cite a post's URL.
- [ ] **Agent readiness,** if the open question says so: whether agents
      can read and use the brand's site and docs.

## 7. Creator media kit

- [ ] **Media kit.** Each creator's channels with their stats, on one page
      a brand can read. Channels with a handle, link and follower count
      exist today, entered by hand.
- [ ] **Stats fetched automatically** from the platforms that allow it,
      entered by hand for the rest.

## Later

Ideas we want, in roughly this order, once the steps above are done.

- **Automatic creator pricing** from channel metrics and past performance.
- **Creator selection.** Brands pick preferred creators, the app suggests
  suitable ones from past performance, and creators get campaign requests
  and accept them in the portal.
- **The full price up front.** With pricing and selection in place, the
  brand sees the full price, including our margin, when it picks creators.

