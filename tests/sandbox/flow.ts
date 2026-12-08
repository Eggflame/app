import { mkdir, rename } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import {
  launch,
  openContext,
  readDemo,
  type Theme,
  type ViewportName,
} from "./browser";
import { start } from "./lifecycle";

interface FlowOptions {
  name: string;
  out: string;
  persona?: string;
  viewport?: ViewportName;
  theme?: Theme;
}

interface FlowTools {
  page: Page;
  shot: (label: string) => Promise<string>;
}

export const runFlow = async (
  {
    name,
    out,
    persona = "admin",
    viewport = "desktop",
    theme = "light",
  }: FlowOptions,
  steps: (tools: FlowTools) => Promise<void>,
): Promise<void> => {
  const startedAt = Date.now();
  await mkdir(out, { recursive: true });
  await start("build");
  const [demo, browser] = await Promise.all([readDemo(), launch()]);
  const context = await openContext(browser, demo, {
    persona,
    viewport,
    theme,
    recordTo: out,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const files: string[] = [];
  const shot = async (label: string) => {
    const file = path.join(out, `${name}--${label}.png`);
    await page.screenshot({ path: file, fullPage: true });
    files.push(file);
    return file;
  };

  try {
    await steps({ page, shot });
  } catch (error) {
    await shot("failed").catch(() => undefined);
    throw error;
  } finally {
    await context.close();
    const video = await page.video()?.path();
    if (video) {
      const file = path.join(out, `${name}.webm`);
      await rename(video, file);
      files.push(file);
    }
    await browser.close();
    console.log(files.join("\n"));
    console.error(
      `[sandbox] flow "${name}" took ${((Date.now() - startedAt) / 1000).toFixed(1)} s`,
    );
  }
};
