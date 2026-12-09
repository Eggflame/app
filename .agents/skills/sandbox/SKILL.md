---
name: sandbox
description: Look at a change in the running Eggflame app. One command takes screenshots of any route at desktop and phone size in light and dark, and one short script clicks through a flow with screenshots and a video. Use it to verify any UI or flow change, to make before-and-after evidence for a PR, or when asked to show a page.
---

# Sandbox

The sandbox is this worktree's own copy of the app: a production build, its own database on a MongoDB shared by all sandboxes on the machine, fake Stripe and seeded data. `docs/engineering/testing.md` explains how it works.

## Start

A fresh worktree, or a pull that changed `prisma/`, needs `pnpm install && pnpm db:generate` first.

```sh
pnpm sandbox start         # build + start, about 35 s, or instant when it runs already
pnpm sandbox start --dev   # next dev with hot reload, only while a person watches
```

- You rarely need `start`: `sandbox:shots`, `sandbox open` and flows start the sandbox themselves.
- They also rebuild after you edit code, in 10 to 20 s, and keep the seeded data. Never restart the sandbox to see an edit.
- It prints `.sandbox/demo.json`: `baseUrl`, `fakeServicesUrl`, the `personas` and the `seeded` ids.
- Each worktree gets its own ports. Never set a port and never copy a URL from another worktree.
- It stops itself after 5 minutes without use. Set `SANDBOX_IDLE_MINUTES` to change that.
- Never use `pnpm dev` to verify. It needs a real `.env` and database.

## Stop

Other worktrees run sandboxes too. When your checks are done, stop yours: add `--stop` to the last `sandbox:shots` call, or run `pnpm sandbox stop`.

## Look: screenshots

```sh
pnpm sandbox:shots --out <absolute dir> [--persona brand] [--record] [--stop] /admin/payouts /admin/campaigns/<id>
```

- One PNG per route, size and theme: `<route>--<desktop|phone>--<light|dark>.png`. Desktop is 1440x900 and phone is 375x667.
- It waits until the page is ready, so the files never show a skeleton.
- It exits 1 when a page answers HTTP 400 or more, redirects (a wrong persona gets a 404), or scrolls sideways. It prints each problem.
- `--record` adds a scroll-through `.webm` per route and size.
- Pass every route in one call. Ten routes take about 7 s.
- For before and after, run it once before your first edit and once after, into two folders. The second run rebuilds by itself. Add `--stop` to it when you are done.

### In CI

```sh
pnpm test:ci shots [--persona brand] /admin/payouts /admin/campaigns/<id>
```

- Use this when you only need the screenshots. It runs `sandbox:shots` on a CI runner at your pushed HEAD, prints the problems, and downloads the PNGs to `reports/ci/<run id>/shots/`.
- Use the local sandbox for flows, `open`, and before-and-after runs of uncommitted edits.

## Act: a flow

Write one script per flow in `.sandbox/flows/`. Git ignores that folder.

```ts
import { visit } from "../../tests/sandbox/browser";
import { runFlow } from "../../tests/sandbox/flow";

runFlow(
  { name: "payouts-search", out: process.argv[2], viewport: "phone" },
  async ({ page, shot }) => {
    await visit(page, "/admin/payouts");
    await page.getByPlaceholder("Search payouts...").fill("Sandbox");
    await page.getByText("Sandbox Creator").waitFor();
    await shot("filtered");
  },
);
```

```sh
pnpm exec tsx .sandbox/flows/payouts-search.ts <absolute dir>
```

- `page` is a Playwright page, logged in as `persona` (default `admin`). The run writes one `.webm` of the whole flow, and `<name>--failed.png` when a step throws.
- Use `visit()` to navigate. It waits until the page is ready.
- After a click, wait for the result you expect to see, then call `shot()`. Wait for the new text, not for the old element to go.
- Never add a fixed wait. When a wait times out, the selector or the app is wrong.
- Use the selector helpers in `tests/helpers/ui.ts` for tabs, toasts, comboboxes and confirm dialogs.
- When the flow proves behavior that must stay, turn it into a spec in `tests/e2e/`.

## Explore

Use agent-browser only to find out what is on a page, for example which roles and labels a flow script can use.

```sh
pnpm sandbox open /admin/payouts             # as admin
pnpm sandbox open /brand --persona brand     # as brand
```

- It logs in, opens the route, waits until the page is ready and prints the snapshot. It needs `agent-browser` on PATH.
- Each sandbox has its own browser session, `sandbox-<app port>`. Close it with `agent-browser close --session sandbox-<app port>`.

Then write the flow. Do not click through a flow by hand with agent-browser.

## Personas and data

| Persona | Login | Lands on |
|---|---|---|
| `admin` | `admin@eggflame.com` | `/admin` |
| `brand` | `maya@vectorbase.dev`, owner of Vectorbase | `/brand` |
| `creator` | `noa@creator.test`, Noa Fischer, booked by Northwind Labs | `/creator` |

- The `default` scenario seeds Acme Brand, Sandbox Creator and the active campaign "Acme Launch" with an open invoice and a pending payout, plus the Vectorbase brand demo and the Noa Fischer creator demo: a Markdown brief, an overdue, a published and approved, and a paid deliverable.
- A flow changes the data. Run `pnpm sandbox reset` before a flow that needs the seeded start. Read `demo.json` again after it.
- To drive fake Stripe (pay an invoice, set the balance, fail the next call), post to `<fakeServicesUrl>/__control/<operation>`. The operations are in `tests/fakes/control.ts`.

## Show it

Show the files in the thread. A path alone is not evidence.

## When it fails

- `start` fails or hangs: read `.sandbox/sandbox.log`. A build error shows there.
- `pnpm sandbox:shots` exits 1 with a list of problems: an HTTP error, a redirect, or an element that scrolls sideways. Fix the route, the persona or the layout, then run it again.
- A flow times out after 10 s on one step: the selector or the app is wrong. Run `pnpm sandbox open <route>` to see the real roles and labels.
