import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type RenderedState, visibleText } from "@/test/page-states";

const shotsDir = process.env.SHOTS_DIR;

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

type Job = {
  name: string;
  label: string;
  dark: boolean;
  width: number;
  file: string;
  html: string;
};
export type Manifest = { jobs: Job[]; sheets: string[] };

export function shootStates<F>(
  page: string,
  states: RenderedState<F>[],
  {
    width = 1280,
    key = (state) => textShape(state.html),
  }: { width?: number; key?: (state: RenderedState<F>) => string } = {},
): void {
  if (!shotsDir) return;
  const picked = dedupe(states, key);
  const dir = join(shotsDir, page);
  mkdirSync(dir, { recursive: true });
  const jobs: Job[] = picked.flatMap((state, i) =>
    variants.map((variant) => ({
      name: state.name,
      label: variant.label,
      dark: variant.dark,
      width: variant.phone ? 390 : width,
      file: `${String(i).padStart(3, "0")}-${variant.label}.png`,
      html: state.html,
    })),
  );
  const figure = (job: Job) =>
    `<figure style="margin:0"><figcaption style="padding:4px 0">${job.name} · ${job.label}</figcaption><img src="${job.file}" style="width:100%;border:1px solid #444"></figure>`;
  const head = `<!doctype html><body style="margin:0;background:#1b1b1b;color:#ddd;font:13px system-ui"><p style="padding:8px">${page}: ${picked.length} of ${states.length} states</p>`;
  const grid = (items: Job[]) =>
    `<div style="display:grid;grid-template-columns:3fr 3fr 1fr;gap:10px;padding:8px;align-items:start">${items.map(figure).join("")}</div>`;
  writeFileSync(join(dir, "index.html"), `${head}${grid(jobs)}</body>`);
  const perSheet = variants.length * 2;
  const sheets: string[] = [];
  for (let i = 0; i * perSheet < jobs.length; i++) {
    const file = `sheet-${String(i + 1).padStart(2, "0")}`;
    writeFileSync(
      join(dir, `${file}.html`),
      `${head}${grid(jobs.slice(i * perSheet, (i + 1) * perSheet))}</body>`,
    );
    sheets.push(file);
  }
  const manifest: Manifest = { jobs, sheets };
  writeFileSync(join(dir, "shots.json"), JSON.stringify(manifest));
  writeFileSync(
    join(dir, "states.txt"),
    states
      .map((state) => `${state.name}\n    ${visibleText(state.html)}`)
      .join("\n"),
  );
}
