import { mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { Browser, Page } from "@playwright/test";
import {
  type Demo,
  launch,
  openContext,
  readDemo,
  setTheme,
  THEMES,
  type Theme,
  VIEWPORTS,
  type ViewportName,
  visit,
} from "./browser";
import { start, stop } from "./lifecycle";
import { SANDBOX_DIR } from "./paths";

const PAGES_AT_ONCE = 8;

export const SHOTS_USAGE =
  "usage: pnpm sandbox shots <route>... [--persona admin|brand|creator] [--out <dir>] [--record] [--stop]";

const slug = (route: string) =>
  route.replace(/^\/|\/$/g, "").replace(/[^a-z0-9]+/gi, "-") || "home";

const sideways = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) {
      found.push(`page ${root.scrollWidth}px wide in ${root.clientWidth}px`);
    }
    for (const element of document.querySelectorAll<HTMLElement>("body *")) {
      const { overflowX } = getComputedStyle(element);
      const scrolls = overflowX === "auto" || overflowX === "scroll";
      if (scrolls && element.scrollWidth > element.clientWidth + 1) {
        const name = `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 80)}`;
        found.push(
          `${name} ${element.scrollWidth}px wide in ${element.clientWidth}px`,
        );
      }
    }
    return found;
  });

const pool = async <T>(tasks: (() => Promise<T>)[], size: number) => {
  const results: T[] = [];
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const index = next;
      next += 1;
      results[index] = await tasks[index]();
    }
  };
  await Promise.all(Array.from({ length: size }, worker));
  return results;
};

interface Shot {
  file: string;
  problems: string[];
}

const capture = async (
  browser: Browser,
  demo: Demo,
  out: string,
  persona: string,
  routes: string[],
): Promise<Shot[]> => {
  const contexts = await Promise.all(
    (Object.keys(VIEWPORTS) as ViewportName[]).map(async (viewport) => ({
      viewport,
      context: await openContext(browser, demo, {
        persona,
        viewport,
        theme: THEMES[0],
      }),
    })),
  );

  const tasks = contexts.flatMap(({ viewport, context }) =>
    routes.map((route) => async () => {
      const page = await context.newPage();
      const response = await visit(page, route);
      const label = `${slug(route)}--${viewport}`;
      const problems: string[] = [];
      if (response && response.status() >= 400) {
        problems.push(`${label}: HTTP ${response.status()}`);
      }
      const landed = new URL(page.url()).pathname;
      const expected = new URL(route, demo.baseUrl).pathname;
      if (landed !== expected) {
        problems.push(`${label}: landed on ${landed}`);
      }
      const shots: Shot[] = [];
      for (const theme of THEMES) {
        const name = `${slug(route)}--${viewport}--${theme}`;
        await setTheme(page, theme);
        const file = path.join(out, `${name}.png`);
        await page.screenshot({ path: file, fullPage: true });
        shots.push({ file, problems: [] });
      }
      for (const issue of await sideways(page)) {
        problems.push(`${label}: ${issue}`);
      }
      shots[0].problems.push(...problems);
      await page.close();
      return shots;
    }),
  );

  const shots = await pool(tasks, PAGES_AT_ONCE);
  await Promise.all(contexts.map(({ context }) => context.close()));
  return shots.flat();
};

const record = async (
  browser: Browser,
  demo: Demo,
  out: string,
  persona: string,
  routes: string[],
  viewport: ViewportName,
  theme: Theme,
): Promise<string[]> => {
  const files: string[] = [];
  for (const route of routes) {
    const context = await openContext(browser, demo, {
      persona,
      viewport,
      theme,
      recordTo: out,
    });
    const page = await context.newPage();
    await visit(page, route);
    const height = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y < height; y += 450) {
      await page.mouse.wheel(0, 450);
      await page.waitForTimeout(250);
    }
    await page.waitForTimeout(400);
    await context.close();
    const video = await page.video()?.path();
    if (video) {
      const file = path.join(out, `${slug(route)}--${viewport}.webm`);
      await rename(video, file);
      files.push(file);
    }
  }
  return files;
};

const stamp = () => new Date().toISOString().replace(/\D/g, "").slice(0, 14);

export const shots = async (args: string[]): Promise<string> => {
  const { values, positionals: routes } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: "string" },
      persona: { type: "string", default: "admin" },
      record: { type: "boolean", default: false },
      stop: { type: "boolean", default: false },
    },
  });
  if (routes.length === 0 || !routes.every((route) => route.startsWith("/"))) {
    throw new Error(SHOTS_USAGE);
  }
  const out = path.resolve(
    values.out ?? path.join(SANDBOX_DIR, "shots", stamp()),
  );

  try {
    await start("build");
    const startedAt = Date.now();
    const demo = await readDemo();
    await mkdir(out, { recursive: true });
    const browser = await launch();

    const taken = await capture(browser, demo, out, values.persona, routes);
    const videos = values.record
      ? (
          await Promise.all(
            (Object.keys(VIEWPORTS) as ViewportName[]).map((viewport) =>
              record(
                browser,
                demo,
                out,
                values.persona,
                routes,
                viewport,
                "light",
              ),
            ),
          )
        ).flat()
      : [];
    await browser.close();

    console.error(
      `[sandbox] ${taken.length} screenshots, ${videos.length} recordings in ${((Date.now() - startedAt) / 1000).toFixed(1)} s`,
    );
    const problems = taken.flatMap(({ problems }) => problems);
    if (problems.length > 0) {
      console.error(`\nProblems:\n${problems.join("\n")}`);
      process.exitCode = 1;
    }
    return [...taken.map(({ file }) => file), ...videos].join("\n");
  } finally {
    if (values.stop) await stop();
  }
};
