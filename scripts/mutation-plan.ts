import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { moduleOf } from "./mutation-report";
import { expand, pathGlobs, shards } from "./mutation-shards";

const args = process.argv.slice(2);
const sinceAt = args.indexOf("--since");
const since = sinceAt === -1 ? "" : (args[sinceAt + 1] ?? "");
const paths = args.filter(
  (arg, i) =>
    arg !== "" && (sinceAt === -1 || (i !== sinceAt && i !== sinceAt + 1)),
);

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const config: { mutate: string[] } = JSON.parse(
  readFileSync("stryker.config.json", "utf8"),
);
const defaults = expand(config.mutate);

let selected: string[];
try {
  selected = paths.length
    ? expand(paths.flatMap((path) => pathGlobs(path)))
    : defaults;
} catch (error) {
  selected = fail((error as Error).message);
}

if (since.startsWith("-")) fail(`Not a ref: ${since}`);
if (since) {
  const changed = new Set(
    execFileSync("git", ["diff", "--name-only", `${since}...HEAD`], {
      encoding: "utf8",
    })
      .split("\n")
      .filter(Boolean),
  );
  selected = selected.filter((file) => changed.has(file));
}

const everything = (module: string) =>
  defaults.some((file) => moduleOf(file) === module)
    ? defaults.filter((file) => moduleOf(file) === module)
    : expand(pathGlobs(module));

const plan = shards(selected, everything);
const matrix = {
  include: plan.map(({ module, slug, files }) => ({
    module,
    slug,
    files: files.join(" "),
  })),
};
const complete = since
  ? ""
  : plan
      .filter((shard) => shard.complete)
      .map((shard) => shard.module)
      .join(" ");

console.log(JSON.stringify({ ...matrix, complete }, null, 2));
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `matrix=${JSON.stringify(matrix)}\ncount=${plan.length}\ncomplete=${complete}\n`,
  );
}
