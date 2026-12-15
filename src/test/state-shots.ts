import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type RenderedState, visibleText } from "@/test/page-states";

const shotsDir = process.env.SHOTS_DIR;
const shotsCss = process.env.SHOTS_CSS;

function textShape(html: string): string {
  return visibleText(html).replace(/\d[\d.,]*/g, "#");
}

function dedupe<F>(
  states: RenderedState<F>[],
  key: (state: RenderedState<F>) => string,
): RenderedState<F>[] {
  const seen = new Set<string>();
  return states.filter((state) => {
    const k = key(state);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const variants = [
  { label: "light", dark: false, phone: false },
  { label: "dark", dark: true, phone: false },
  { label: "phone", dark: false, phone: true },
];

export async function shootStates<F>(
  page: string,
  states: RenderedState<F>[],
  {
    width = 1280,
    key = (state) => textShape(state.html),
  }: { width?: number; key?: (state: RenderedState<F>) => string } = {},
): Promise<void> {
  if (!shotsDir || !shotsCss) return;
  const picked = dedupe(states, key);
  const dir = join(shotsDir, page);
  mkdirSync(dir, { recursive: true });
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  const doc = `<!doctype html><html><head><style>${readFileSync(shotsCss, "utf8")}</style></head><body class="bg-background text-foreground"><div id="root" class="p-6"></div></body></html>`;
  const jobs = picked.flatMap((state, i) =>
    variants.map((variant) => ({
      state,
      variant,
      width: variant.phone ? 390 : width,
      file: `${String(i).padStart(3, "0")}-${variant.label}.png`,
    })),
  );
  const tabs = await Promise.all(
    Array.from({ length: Math.min(6, jobs.length) }, async () => {
      const tab = await browser.newPage({ viewport: { width, height: 2400 } });
      await tab.setContent(doc);
      return tab;
    }),
  );
  const overflow: string[] = [];
  let next = 0;
  await Promise.all(
    tabs.map(async (tab) => {
      while (next < jobs.length) {
        const job = jobs[next++];
        await tab.setViewportSize({ width: job.width, height: 2400 });
        const wide = await tab.evaluate(
          ({ html, dark }) => {
            document.documentElement.classList.toggle("dark", dark);
            const root = document.getElementById("root");
            if (root) root.innerHTML = html;
            return document.documentElement.scrollWidth > window.innerWidth;
          },
          { html: job.state.html, dark: job.variant.dark },
        );
        if (wide) overflow.push(`${job.state.name} (${job.variant.label})`);
        await tab.locator("#root").screenshot({ path: join(dir, job.file) });
      }
    }),
  );
  const figure = (job: (typeof jobs)[number]) =>
    `<figure style="margin:0"><figcaption style="padding:4px 0">${job.state.name} · ${job.variant.label}</figcaption><img src="${job.file}" style="width:100%;border:1px solid #444"></figure>`;
  const head = `<!doctype html><body style="margin:0;background:#1b1b1b;color:#ddd;font:13px system-ui"><p style="padding:8px">${page}: ${picked.length} of ${states.length} states</p>`;
  const grid = (items: typeof jobs) =>
    `<div style="display:grid;grid-template-columns:3fr 3fr 1fr;gap:10px;padding:8px;align-items:start">${items.map(figure).join("")}</div>`;
  writeFileSync(join(dir, "index.html"), `${head}${grid(jobs)}</body>`);
  const sheet = await browser.newPage({
    viewport: { width: 1800, height: 900 },
  });
  const perSheet = variants.length * 2;
  for (let i = 0; i * perSheet < jobs.length; i++) {
    const file = join(dir, `sheet-${String(i + 1).padStart(2, "0")}`);
    writeFileSync(
      `${file}.html`,
      `${head}${grid(jobs.slice(i * perSheet, (i + 1) * perSheet))}</body>`,
    );
    await sheet.goto(`file://${file}.html`);
    await sheet.screenshot({ path: `${file}.png`, fullPage: true });
  }
  await browser.close();
  writeFileSync(join(dir, "overflow.txt"), overflow.join("\n"));
  writeFileSync(
    join(dir, "states.txt"),
    states
      .map((state) => `${state.name}\n    ${visibleText(state.html)}`)
      .join("\n"),
  );
}
