import { readFile } from "node:fs/promises";
import {
  type Browser,
  type BrowserContext,
  chromium,
  type Page,
  type Response,
} from "@playwright/test";
import { z } from "zod";
import { TIMEZONE_COOKIE_NAME } from "@/config/app";
import { touchActivity } from "./activity";
import { DEMO_FILE } from "./paths";

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 375, height: 667 },
};
export const THEMES = ["light", "dark"] as const;

export type ViewportName = keyof typeof VIEWPORTS;
export type Theme = (typeof THEMES)[number];

const demoSchema = z.object({
  baseUrl: z.string(),
  personas: z.record(
    z.string(),
    z.object({ cookie: z.object({ name: z.string(), value: z.string() }) }),
  ),
});

export type Demo = z.infer<typeof demoSchema>;

export const readDemo = async (): Promise<Demo> => {
  await touchActivity();
  return demoSchema.parse(JSON.parse(await readFile(DEMO_FILE, "utf8")));
};

export const launch = (): Promise<Browser> => chromium.launch();

interface ContextOptions {
  persona: string;
  viewport: ViewportName;
  theme: Theme;
  recordTo?: string;
}

export const openContext = async (
  browser: Browser,
  demo: Demo,
  { persona, viewport, theme, recordTo }: ContextOptions,
): Promise<BrowserContext> => {
  const cookie = demo.personas[persona]?.cookie;
  if (!cookie) throw new Error(`no persona "${persona}" in ${DEMO_FILE}`);

  const context = await browser.newContext({
    baseURL: demo.baseUrl,
    viewport: VIEWPORTS[viewport],
    colorScheme: theme,
    reducedMotion: "reduce",
    recordVideo: recordTo
      ? { dir: recordTo, size: VIEWPORTS[viewport] }
      : undefined,
  });
  await context.addCookies([
    {
      ...cookie,
      domain: new URL(demo.baseUrl).hostname,
      path: "/",
      secure: cookie.name.startsWith("__Secure-"),
    },
    {
      name: TIMEZONE_COOKIE_NAME,
      value: Intl.DateTimeFormat().resolvedOptions().timeZone,
      url: demo.baseUrl,
    },
  ]);
  await context.addInitScript((value) => {
    localStorage.setItem("theme", value);
  }, theme);
  return context;
};

export const READY_EXPRESSION = `Object.keys(document.documentElement).some((key) => key.startsWith("__reactFiber$")) && !document.querySelector('div[hidden][id^="S:"], template[id^="B:"], template[id^="P:"], [data-slot="skeleton"]')`;

const HIDE_DEV_TOOLS = "nextjs-portal { display: none !important; }";

export const settle = async (page: Page): Promise<void> => {
  await page.waitForFunction(READY_EXPRESSION);
  await page.evaluate(() => document.fonts.ready);
};

export const visit = async (
  page: Page,
  route: string,
): Promise<Response | null> => {
  const response = await page.goto(route);
  await page.addStyleTag({ content: HIDE_DEV_TOOLS });
  await settle(page);
  return response;
};

const nextFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );

export const setTheme = async (page: Page, theme: Theme): Promise<void> => {
  // Pages in one context share localStorage, so writing the theme there
  // would switch the other open pages too. A dispatched event reaches only
  // this page.
  await page.evaluate((value) => {
    window.dispatchEvent(
      new StorageEvent("storage", { key: "theme", newValue: value }),
    );
  }, theme);
  try {
    await page.waitForFunction(
      (value) => document.documentElement.classList.contains(value),
      theme,
      { timeout: 2_000 },
    );
  } catch {
    throw new Error(`the ${theme} theme did not apply on ${page.url()}`);
  }
  await nextFrames(page);
};
