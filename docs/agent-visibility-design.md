# Agent visibility: how AI agents see a brand

**Status: being designed.** Nothing here is built. This records the idea,
the market it enters, what has been decided and the questions still open,
so the discussion can continue later. The work is steps 2 and 6 of the
[roadmap](roadmap.md#2-agent-visibility-a-first-version).

## The idea

People increasingly ask AI assistants and agents (ChatGPT, Claude, Gemini,
Perplexity, Copilot, coding agents) what to use. For the AI and developer
tool companies Eggflame works for, being named in those answers matters as
much as ranking in search.

Eggflame audits how visible a brand is in AI agents: for the questions its
buyers ask, which agents mention it, how they describe it, which
competitors they name instead, and which sources they cite. Then it runs
creator campaigns aimed at the gaps the audit found, and audits again to
show what changed.

## The market

A scan of the market in December 2026 found:

- **AI visibility tools are crowded and well funded.** Profound leads, with
  a self-serve tier for smaller companies; Peec AI, AthenaHQ, Bluefish,
  Evertune, Otterly and Rankscale compete below it, and consolidation has
  started. These are more likely partners or data sources for Eggflame than
  rivals.
- **Incumbents give the audit away.** Semrush and Ahrefs offer free AI
  visibility checks, and Cloudflare and Chrome Lighthouse check whether
  agents can read and use a site. An audit on its own isn't something to
  sell.
- **Creator marketing has started to sell AI visibility.** Later launched
  Creator AEO in 2026, built into its own creator platform. Influencer
  (with Profound) and Linqia (with AirOps) offer the same through
  partnerships. CreatorIQ has published research on creator conversation
  about AI brands, but no product. Agencies report clients asking for it.
  These are the direct competitors.

## Where Eggflame stands out

- **The whole loop in one place.** Audit the gaps in AI answers, brief
  creators on those exact questions, then audit again. Only Later does
  both creator marketing and AI visibility itself; the others stitch
  partners together.
- **AI brands only.** For an AI or developer tool company, visibility also
  means whether coding agents and assistants recommend its API or SDK.
  That depends on YouTube tutorials, GitHub, docs and comparison content:
  creator territory, and nobody owns it yet.
- **Proof as the product.** Audits that tie a change in AI answers to
  specific creator posts. Every vendor claims creators drive citations;
  measuring it is the hard part, and the moat.

The risks: Later and CreatorIQ have scale and could add a focus on AI
brands quickly, and Profound partners with whoever brings it customers.
Speed and depth in the niche are the edge.

## Decided so far

Decided on 2026-12-06:

- **The audit is the hook, not the product.** What Eggflame sells is
  creator campaigns that change what agents say, with the audits as proof.
- **For AI brands,** Eggflame's existing customers, not a general GEO tool.
- **Part of the platform,** next to campaigns, tracked links and brand
  analytics, not a separate product.
- **Two versions** ([Two versions](#two-versions)): a limited first one,
  quick to build, for existing customers to try, then a full review system
  tied into campaign planning.
- **An LLM writes the questions** from research on the brand: its website
  and other material where needed. They go straight into the audit with no
  review, and every audit shows the questions it asked.
- **Early in the roadmap.** The first version comes right after the link
  tracking work, ahead of brand analytics.

## Two versions

**A first version** that is easy to build and already useful. An admin
runs an audit on demand. An LLM writes the brand's questions from
research on its website and other material where needed, and they go
straight into the audit: a
few agents, asked each question several times through their APIs, with
the answers kept. The brand reads the results in the brand portal.
Existing customers get it first, to find out whether they value it before
more is built. It leaves out schedules, campaign links, proof per post and
data partners.

**The review system** follows if the first version lands. Audits run on a
schedule and are compared over time, the gaps they find become a
campaign's targets and the deliverables' briefs, and changes in answers
are tied to the creator posts behind them. This is the loop that sets
Eggflame apart ([Where Eggflame stands out](#where-eggflame-stands-out)),
and it builds on the campaign work in the portal.

## Open questions

- **Which agents and models,** and how answers are collected: through
  their APIs in the first version; later perhaps from a data partner such
  as Profound or Peec.
- **The questions asked per brand:** how many, which material the
  research reads beyond the website, and whether the brand sees or adds
  to them.
- **How a change is tied to a creator post:** citations of the post's URL
  are direct; mentions without a citation are not. Answers vary between
  runs, so each question is asked several times and results are compared
  as rates, not single answers.
- **Agent readiness:** whether the audit also checks that agents can read
  and use the brand's site and docs, which most tools cover separately.
- **What the brand sees** in the first version's report, and what an
  admin checks before a brand sees it (product principle 5 puts admins
  first).
- **Pricing:** a free first audit to win the campaign, or a paid audit
  with campaigns on top.
- **Cost:** running many questions across several agents on a schedule
  costs money per run, which sets how often audits run.
