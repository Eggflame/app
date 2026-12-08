---
name: eggflame-guidelines
description: Standard working guidelines for the Eggflame app codebase. Use for any development work in this repo — writing or changing code, adding dependencies, restructuring files, tracking work in issues, and merging PRs.
---

# Eggflame working guidelines

Follow these whenever you work in this repo. `AGENTS.md` has the commands,
the structure and the conventions; this skill is about how the work goes.

## Work in a worktree

Several development jobs run at the same time, so each one gets its own
git worktree; nobody edits the main checkout directly.

- **Before changing any file**, get a worktree on a new branch from the
  latest `origin/main`, and do all the work there. Questions that only read
  the code need none.
  - **In T3 Code** (its `t3_*` tools are there): move the thread into one
    with `t3_worktree_handoff` (`startFromOrigin: true`), so T3's own run
    command starts the app from the same folder. A worktree made with
    `git worktree add` is unknown to T3: its run command then starts the
    main checkout, without the change. `t3_worktree_status` says whether
    the thread has one.
  - **Elsewhere:** `git fetch origin && git worktree add
    .claude/worktrees/<name> -b <branch> origin/main` (or `EnterWorktree`).
- A new worktree has no `node_modules` and no Prisma client: run `pnpm
  install && pnpm db:generate` before building, testing or starting the
  sandbox there.
- Each worktree gets its own sandbox and e2e ports. Never set a port
  variable, and never use a URL from another worktree.
- **When the PR is merged**, clean up: leave the worktree, remove it (`git
  worktree remove <path>`, the path `t3_worktree_status` or `git worktree
  list` gives), delete the branch locally and on GitHub (`git branch -D
  <branch>`, `git push origin --delete <branch>` if the merge didn't),
  `git worktree prune`, and `git pull` on `main` in the main checkout. Run
  `pnpm install` there too when the pull changed `pnpm-lock.yaml`, and
  `pnpm db:generate` when it changed `prisma/schema.prisma`.
- `pnpm worktrees:clean` lists the worktrees of merged or closed work that
  hold nothing unsaved, and their size. `--build-output` lists only the
  build output (`.next`, `.sandbox/next`) of idle worktrees. Both delete only with `--apply`, and
  deleting data needs the maintainer's yes.

## Read the domain first

Real money moves through Stripe in this app. Before changing a domain,
read its file in `docs/domain/` and use the words in `docs/GLOSSARY.md`.
A change to how money, invoices, payouts or transfers behave states the
rule it follows from that file, or updates the file in the same change.

## Code quality: the housekeeping skill

- The rules for simple, well-designed code (shortest solution, KISS, YAGNI,
  DRY, cohesion, coupling, unused code and dependencies, security, one
  consistent look in the UI) are in the `housekeeping` skill. Write code
  with them in mind from the start.
- **Before finishing any development work** (saying it's done, committing,
  opening a PR), run the housekeeping skill's short pass.
- Many of the repo's rules are enforced by tests rather than lint:
  `src/features/action-clients.test.ts` (each action on its client),
  `src/lib/component-canon.test.ts` (shared UI components),
  `src/lib/lib-imports.test.ts` (`src/lib/` imports no feature),
  `src/docs.test.ts` (links and cited paths in the docs resolve). When one
  fails, follow it rather than adding an exception; its message says what
  to use instead.

## Look at what you changed

A UI or flow change is checked in the running app, not only in tests: the
`sandbox` skill takes screenshots and clicks through flows. A PR with a
visible change carries before-and-after evidence (`file-pr` skill).

## Prefer existing dependencies

- Before adding a dependency, check `package.json`. The UI has shadcn/ui
  components in `src/components/ui/`, Radix and Base UI underneath,
  Phosphor icons from `@/components/icons` (regular weight, fill for the
  active nav item), `sonner` toasts, react-hook-form with zod for
  forms, `@tanstack/react-table` for tables, Plate for rich text,
  `recharts` for charts, `date-fns` for dates and `nuqs` for URL state.
- Use an existing dependency (or the platform) when it can do the job
  reasonably. Only add a new one when nothing in place fits, and say why
  in your summary. knip fails on one nothing imports.
- `stripe` is pinned to the API version in
  `src/config/stripe-api-version.ts`, which the fake Stripe in
  `tests/fakes/` copies: an update comes with the fake updated.
- `services/redirect/` has its own `package.json` and lockfile. A
  dependency there is added there, not at the root.

## Capture lessons as skills

- When you learn something during development that would make the work go
  better next time (a gotcha, a working command, a pattern that fits this
  codebase, a mistake to avoid), record it in a skill in `.agents/skills/`.
- Skills live only in `.agents/skills/` (the open Agent Skills format), so
  every coding agent can read them: `.claude/skills` is a symlink to that
  folder because Claude Code only looks there. Don't list the skills in
  `AGENTS.md`.
- A fact every task needs (a command, a convention) goes in `AGENTS.md`; a
  how-to for one kind of work goes in the skill for it; a decision about a
  domain goes in `docs/domain/`. Add to an existing skill when it fits one
  (including this file); otherwise create a new skill with a focused name
  and a `description` saying when to use it.
- Keep entries short and concrete. Update or remove ones that turn out to
  be wrong.

## Tracking work in GitHub issues

Bugs, features and chores are tracked as issues on `Eggflame/app`. How to
write and split them is in the `file-issue` skill. `docs/roadmap.md` is the
plan: the order of the work. The reasons for that order, and changes to
it, go in `docs/decisions.md` as a dated entry. Issues hold the concrete
work.

- **Before starting work**, look for its issue (`gh issue list --search
  "<words>"`, or `--state all`). If there is none, open one, unless the
  change is trivial (a typo, a one-line fix). Link the issue to the thread
  (`link_issue`) when that tool is available.
- **Found something you won't fix now?** A bug the tests turned up that is
  out of scope, a follow-up, a "still to do" in a PR: open an issue for it
  instead of leaving it only in a PR description, and mention its number
  in the PR.
- **PRs close their issue:** put `Closes #N` in the PR description (one
  line per issue) so merging closes it.
- **Roadmap items and issues:** when an issue is opened for a roadmap item,
  add its number to the item (`- [ ] **Media kit.** (#N) …`). Tick the item
  when the issue closes. Only open issues for roadmap items that are about
  to be worked on, not the whole list in advance.
- **Finishing a roadmap item:** tick it in the PR that finishes it and
  shrink it to one line with the PR numbers. The details belong in the PR
  and the domain notes (`docs/domain/`); a follow-up the item mentioned
  becomes an open item or an issue.
- **The plan changes:** reordering, adding or dropping roadmap items comes
  with an entry in `docs/decisions.md`: what was decided, why, and what
  moved.
- **The repository is private, the data is not ours.** Issues and PRs
  must not contain real data: no real brand or creator names, email
  addresses, bank or tax details, invoice amounts, Stripe ids, tokens or
  API keys. Describe the case in general terms, or with the sandbox's
  seeded data.

## Merging PRs

- **The maintainer approves the work first.** When the work is done, say
  so and stop: the maintainer reviews it and tries it. Open a PR only when
  asked for one (`file-pr` skill). Never open a PR and merge it on your
  own.
- **Then merge it yourself through the merge queue:** after opening a PR
  you were asked for, merge main into it if it is behind, then run
  `gh pr merge <N> --squash` without asking again. It queues the PR once
  the required `gate` check passes, and the queue lands it after `gate`
  passes again on the merged result. Failed checks get fixed, not merged.
  Never use `--admin`: it skips the queue and `gate`. The merge deploys
  the devserver (`devserver.yaml`); that is expected.
- Production is never part of a merge: releases are the `release` skill,
  and agents never publish one, deploy by hand or touch production data.
- After merging a PR, clean up its worktree and branch and pull `main` in
  the main checkout (see "Work in a worktree") **before** settling or
  organizing the thread.
