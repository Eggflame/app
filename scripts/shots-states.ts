import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, ".screenshots", "states");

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
      env: { ...process.env, SHOTS_DIR: OUT, SHOTS_CSS: css },
    },
  );
  console.log(
    `Contact sheets and states.txt for each page are in ${path.relative(ROOT, OUT)}/.`,
  );
  process.exit(run.status ?? 1);
}

void main();
