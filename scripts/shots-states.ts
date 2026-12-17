import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { type Browser, chromium, type Page } from "@playwright/test";
import type { Manifest } from "../src/test/state-shots";

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, ".screenshots", "states");
const BROWSERS = 3;
const TABS_PER_BROWSER = 2;

type PostCss = (plugins: unknown[]) => {
  process: (css: string, options: { from: string }) => Promise<{ css: string }>;
};

async function compileCss(target: string) {
  const require = createRequire(path.join(ROOT, "package.json"));
  const plugin = require.resolve("@tailwindcss/postcss");
  const postcss: PostCss = createRequire(plugin)("postcss");
  const tailwind = require("@tailwindcss/postcss");
  const from = path.join(ROOT, "src/app/globals.css");
  const out = await postcss([tailwind({ base: ROOT })]).process(
    readFileSync(from, "utf8"),
    { from },
  );
  writeFileSync(target, out.css);
}

async function capture(tab: Page, file: string, selector: string) {
  const box = await tab.evaluate((selector) => {
    const element = document.querySelector(selector);
    if (!element) throw new Error(`No ${selector} to screenshot`);
    if (element === document.documentElement)
      return {
        x: 0,
        y: 0,
        width: element.scrollWidth,
        height: element.scrollHeight,
      };
    const rect = element.getBoundingClientRect();
    return {
      x: rect.x + scrollX,
      y: rect.y + scrollY,
      width: rect.width,
      height: rect.height,
    };
  }, selector);
  const x = Math.floor(box.x);
  const y = Math.floor(box.y);
  const session = await tab.context().newCDPSession(tab);
  const { data } = await session.send("Page.captureScreenshot", {
    format: "png",
    optimizeForSpeed: true,
    captureBeyondViewport: true,
    clip: {
      x,
      y,
      width: Math.ceil(box.x + box.width) - x,
      height: Math.ceil(box.y + box.height) - y,
      scale: 1,
    },
  });
  await session.detach();
  writeFileSync(file, Buffer.from(data, "base64"));
}

async function shootPages(css: string) {
  const pages = readdirSync(OUT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(OUT, entry.name))
    .filter((dir) => existsSync(path.join(dir, "shots.json")))
    .map((dir) => ({
      dir,
      overflow: [] as string[],
      manifest: JSON.parse(
        readFileSync(path.join(dir, "shots.json"), "utf8"),
      ) as Manifest,
    }));
  const shots = pages.flatMap((page) =>
    page.manifest.jobs.map((job) => ({ page, job })),
  );
  const sheets = pages.flatMap((page) =>
    page.manifest.sheets.map((sheet) => path.join(page.dir, sheet)),
  );
  const doc = `<!doctype html><html><head><style>${readFileSync(css, "utf8")}</style></head><body class="bg-background text-foreground"><div id="root" class="p-6"></div></body></html>`;
  let next = 0;
  let nextSheet = 0;
  const work = async (browser: Browser) => {
    const tab = await browser.newPage({
      viewport: { width: 1280, height: 2400 },
    });
    await tab.setContent(doc);
    while (next < shots.length) {
      const { page, job } = shots[next++];
      await tab.setViewportSize({ width: job.width, height: 2400 });
      const wide = await tab.evaluate(
        ({ html, dark }) => {
          document.documentElement.classList.toggle("dark", dark);
          const root = document.getElementById("root");
          if (root) root.innerHTML = html;
          return document.documentElement.scrollWidth > window.innerWidth;
        },
        { html: job.html, dark: job.dark },
      );
      if (wide) page.overflow.push(`${job.name} (${job.label})`);
      await capture(tab, path.join(page.dir, job.file), "#root");
    }
    await tab.close();
    while (nextSheet < sheets.length) {
      const file = sheets[nextSheet++];
      const sheet = await browser.newPage({
        viewport: { width: 1800, height: 900 },
      });
      await sheet.goto(`file://${file}.html`);
      await capture(sheet, `${file}.png`, "html");
      await sheet.close();
    }
  };
  await Promise.all(
    Array.from({ length: BROWSERS }, async () => {
      const browser = await chromium.launch();
      await Promise.all(
        Array.from({ length: TABS_PER_BROWSER }, () => work(browser)),
      );
      await browser.close();
    }),
  );
  for (const page of pages) {
    writeFileSync(
      path.join(page.dir, "overflow.txt"),
      page.overflow.join("\n"),
    );
    rmSync(path.join(page.dir, "shots.json"));
  }
}

async function main() {
  const filter = process.argv[2] ?? "";
  const tests = readdirSync(path.join(ROOT, "src"), {
    recursive: true,
    encoding: "utf8",
  })
    .map((file) => `src/${file.split(path.sep).join("/")}`)
    .filter(
      (file) => file.endsWith(".states.test.tsx") && file.includes(filter),
    )
    .sort();

  if (tests.length === 0) {
    console.error(
      `No page state test matches "${filter}". Pass part of a *.states.test.tsx path, such as payout-page.`,
    );
    process.exit(1);
  }

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const css = path.join(OUT, "app.css");
  await compileCss(css);

  const run = spawnSync(
    "pnpm",
    ["exec", "vitest", "run", "--hookTimeout=600000", ...tests],
    {
      cwd: ROOT,
      stdio: "inherit",
      env: { ...process.env, SHOTS_DIR: OUT },
    },
  );
  await shootPages(css);
  console.log(
    `Contact sheets and states.txt for each page are in ${path.relative(ROOT, OUT)}/.`,
  );
  process.exit(run.status ?? 1);
}

void main();
