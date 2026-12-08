import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sourceFiles } from "@/test/source-files";
import {
  allowedForBrand,
  bannedIn,
  bannedTerms,
  setPhrases,
  uiText,
} from "@/test/ui-text";
import allowlist from "./ui-allowlist.json";

const glossary = readFileSync("docs/GLOSSARY.md", "utf8");
const terms = bannedTerms(glossary);
const phrases = setPhrases(glossary);
const NOT_UI = /^(api|app\/api|scripts)\//;

const flagged = (source: string) =>
  uiText(source, "tsx").flatMap((text) =>
    bannedIn(text, terms, phrases).map(({ term }) => term),
  );

describe("the glossary rule", () => {
  it("reads the banned words from the glossary", () => {
    expect(
      bannedTerms(
        "| **Invoice** | A bill. | `receipt`, `slip`, or adding a `draft` |",
      ).map(({ term }) => term),
    ).toEqual(["receipt", "slip"]);
    expect(terms.length).toBeGreaterThan(0);
    expect(phrases.length).toBeGreaterThan(0);
  });

  it("lets only brand-facing files say the brand's word", () => {
    const [post] = bannedIn("A post", terms, phrases);
    expect(allowedForBrand("features/brand-app/view.tsx", post)).toBe(true);
    expect(allowedForBrand("features/deliverables/view.tsx", post)).toBe(false);
  });

  it("flags banned words in each kind of UI text", () => {
    expect(
      flagged(`
        const column = { header: "Tenant" };
        toast.success("Task saved");
        const a = <Field label="Client">{open ? "Submissions" : null}</Field>;
      `),
    ).toEqual(["tenant", "task", "client", "submission"]);
  });

  it("passes the fixed text, set phrases and code names", () => {
    expect(
      flagged(`
        const client = useClient("client");
        const a = <p className="client">Connect your Stripe account, {client.name}</p>;
      `),
    ).toEqual([]);
  });
});

describe("UI text in src", () => {
  const actual = sourceFiles(/\.tsx?$/)
    .filter(({ file }) => !NOT_UI.test(file))
    .flatMap(({ file, source }) =>
      uiText(source, file.endsWith(".tsx") ? "tsx" : "ts").flatMap((text) =>
        bannedIn(text, terms, phrases)
          .filter((banned) => !allowedForBrand(file, banned))
          .map((banned) => ({ file, text, banned })),
      ),
    );
  const allowed = Object.entries<string[]>(allowlist.wording).flatMap(
    ([file, texts]) => texts.map((text) => `${file}: ${text}`),
  );

  it("uses the glossary terms", () => {
    const known = new Set(allowed);
    expect(
      actual
        .filter(({ file, text }) => !known.has(`${file}: ${text}`))
        .map(
          ({ file, text, banned }) =>
            `${file}: "${text}" says "${banned.term}". Use the term from docs/GLOSSARY.md (${banned.meant}).`,
        ),
    ).toEqual([]);
  });

  it("allowlists only text still in use", () => {
    const used = new Set(actual.map(({ file, text }) => `${file}: ${text}`));
    expect(
      allowed
        .filter((entry) => !used.has(entry))
        .map(
          (entry) =>
            `${entry}. Remove it from src/lib/ui-allowlist.json (#888).`,
        ),
    ).toEqual([]);
  });
});
