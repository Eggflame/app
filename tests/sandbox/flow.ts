import { mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import type { Page } from "@playwright/test";
import {
  launch,
  openContext,
  readDemo,
  type Theme,
  type ViewportName,
} from "./browser";
import { start } from "./lifecycle";
import { SANDBOX_DIR } from "./paths";

interface FlowOptions {
  name: string;
  out: string;
  persona?: string;
  viewport?: ViewportName;
  theme?: Theme;
}

export interface FlowTools {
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

export const FLOW_USAGE =
  "usage: pnpm sandbox flow <file> [--persona admin|brand|creator] [--phone] [--dark] [--out <dir>]";

export const flow = async (args: string[]): Promise<string> => {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      persona: { type: "string", default: "admin" },
      phone: { type: "boolean", default: false },
      dark: { type: "boolean", default: false },
      out: { type: "string" },
    },
  });
  const [file] = positionals;
  if (!file || positionals.length !== 1) throw new Error(FLOW_USAGE);
  const name = path.basename(file).replace(/\.[cm]?tsx?$/, "");
  const steps = (await import(pathToFileURL(path.resolve(file)).href)).default;
  if (typeof steps !== "function") {
    throw new Error(
      `${file} must export default async ({ page, shot }) => { ... }`,
    );
  }
  await runFlow(
    {
      name,
      out: path.resolve(
        values.out ?? path.join(SANDBOX_DIR, "flows-out", name),
      ),
      persona: values.persona,
      viewport: values.phone ? "phone" : "desktop",
      theme: values.dark ? "dark" : "light",
    },
    steps,
  );
  return "";
};
