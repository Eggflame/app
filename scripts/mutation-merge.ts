import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";
import {
  type Report,
  type Summary,
  summarize,
  survivors,
  table,
} from "./mutation-report";
import { merge } from "./mutation-shards";

const OUT = "reports/mutation";
const BASELINE = "tests/mutation/baseline.json";

const args = process.argv.slice(2);
const completeAt = args.indexOf("--complete");
const complete =
  completeAt === -1
    ? []
    : (args[completeAt + 1] ?? "").split(" ").filter(Boolean);
const inputs = args.filter(
  (_, i) => completeAt === -1 || (i !== completeAt && i !== completeAt + 1),
);

if (inputs.length === 0) {
  console.error("Pass the mutation.json file of each shard.");
  process.exit(1);
}

const report = merge(
  inputs.map((file) => JSON.parse(readFileSync(file, "utf8")) as Report),
);
const summary = summarize(report);
const baseline: Summary = JSON.parse(readFileSync(BASELINE, "utf8"));
const markdown = table(
  {
    ...summary,
    modules: Object.fromEntries(
      Object.entries(summary.modules).filter(([name]) =>
        complete.includes(name),
      ),
    ),
  },
  baseline,
);

mkdirSync(dirname(`${OUT}/x`), { recursive: true });
writeFileSync(`${OUT}/mutation.json`, JSON.stringify(report));
writeFileSync(`${OUT}/summary.md`, markdown);
writeFileSync(`${OUT}/survivors.txt`, `${survivors(report).join("\n")}\n`);
console.log(markdown);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
}
