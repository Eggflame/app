---
name: sandbox
description: Look at a change in the running Eggflame app. One command takes screenshots of any route at desktop and phone size in light and dark, and one short script clicks through a flow with screenshots and a video. Use it to verify any UI or flow change, to make before-and-after evidence for a PR, or when asked to show a page.
---

# Sandbox

This worktree's own copy of the app: a production build, seeded data, fake Stripe. Every command starts it and rebuilds after your edits. It stops itself after 5 minutes idle.

A fresh worktree, or a pull that changed `prisma/`, needs `pnpm install && pnpm db:generate` first.

## Screenshots

```sh
pnpm sandbox shots /admin/payouts /admin/campaigns/<id> [--persona brand] [--out <dir>]
```

One PNG per route, size and theme. It prints the paths. It exits 1 on an HTTP error, a redirect or sideways scrolling. For before and after, run it before your first edit and after your last.

## Flows

Write a file in `.sandbox/flows/`:

```ts
import { visit } from "../../tests/sandbox/browser";
import type { FlowTools } from "../../tests/sandbox/flow";

export default async ({ page, shot }: FlowTools) => {
  await visit(page, "/admin/payouts");
  await page.getByPlaceholder("Search payouts...").fill("Sandbox");
  await page.getByText("Sandbox Creator").first().waitFor();
  await shot("filtered");
};
```

```sh
pnpm sandbox flow .sandbox/flows/search.ts [--persona brand] [--phone] [--dark]
```

It writes the screenshots and one video, and prints their paths. After a click, wait for the text you expect, never for a fixed time. The selector helpers in `tests/helpers/ui.ts` cover tabs, toasts, comboboxes and dialogs.

## Other commands

- `pnpm sandbox open <route>`: prints the page's roles and labels, so you can write a flow.
- `pnpm sandbox reset`: back to the seeded data after a flow changed it.
- `pnpm sandbox stop`: when you are done.
- `pnpm test:e2e` runs on this sandbox: it boots it or reuses it, with no second build.
- Fake Stripe: post to `<fakeServicesUrl>/__control/<operation>` from `.sandbox/demo.json`. The operations are in `tests/fakes/control.ts`.

## Personas

`admin` (default), `brand` (Vectorbase) and `creator` (Noa Fischer). The seeded ids are in `.sandbox/demo.json`.

Show the files in the thread. A path alone is not evidence. When a command fails, read `.sandbox/sandbox.log`.
