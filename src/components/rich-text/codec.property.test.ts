import fc from "fast-check";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  deserializeMarkdown,
  serializeToMarkdown,
} from "@/components/rich-text/codec";
import { RichTextContent } from "@/components/rich-text/rich-text-content";

const RUNS = { numRuns: 100 };

const roundTrip = (markdown: string) =>
  serializeToMarkdown(deserializeMarkdown(markdown));

const render = (markdown: string) =>
  renderToStaticMarkup(createElement(RichTextContent, { markdown }));

const syntax = fc.constantFrom(
  "a",
  " ",
  "\n",
  "\n\n",
  "*",
  "**",
  "_",
  "~~",
  "`",
  "```",
  "# ",
  "- ",
  "1. ",
  "- [x] ",
  "> ",
  "---",
  "|",
  "[",
  "]",
  "(",
  ")",
  "<",
  ">",
  "/",
  "!",
  "\\",
  "{",
  "}",
  "=",
  '"',
  ":",
  "&#106;",
  "https://x.io",
  "www.x.io",
  "a@b.co",
  "javascript:alert(1)",
);

const anyMarkdown = fc.oneof(
  fc.array(syntax, { maxLength: 12 }).map((parts) => parts.join("")),
  fc.string({ unit: "binary", maxLength: 40 }),
);

const words = fc
  .array(fc.constantFrom("launch", "brief", "a", "the", "50", "video"), {
    minLength: 1,
    maxLength: 3,
  })
  .map((parts) => parts.join(" "));

const textSpan = fc.oneof(
  words,
  words.map((text) => `**${text}**`),
  words.map((text) => `*${text}*`),
  words.map((text) => `_${text}_`),
  words.map((text) => `[${text}](https://eggflame.com/p)`),
);

const textLine = fc
  .array(textSpan, { minLength: 1, maxLength: 3 })
  .map((spans) => spans.join(" "));

const line = fc.oneof(
  textLine,
  textLine.map((text) => `${text} https://eggflame.com`),
);

const block = fc.oneof(
  line,
  fc.tuple(textLine, line).map((lines) => lines.join("\n")),
  fc.tuple(fc.constantFrom("# ", "## ", "### ", "> "), line).map((parts) => {
    const [marker, text] = parts;
    return `${marker}${text}`;
  }),
  fc
    .tuple(
      fc.constantFrom("- ", "* ", "1. ", "- [x] ", "- [ ] "),
      fc.array(line, { minLength: 1, maxLength: 3 }),
    )
    .map(([marker, items]) => items.map((item) => marker + item).join("\n")),
  fc.constantFrom("---", "***"),
);

const editorMarkdown = fc
  .array(block, { maxLength: 3 })
  .map((blocks) => blocks.join("\n\n"));

const attackUrl = fc.constantFrom(
  "javascript:alert(1)",
  "JavaScript:alert(1)",
  " javascript:alert(1)",
  "java\tscript:alert(1)",
  "&#106;avascript:alert(1)",
  "javascript&colon;alert(1)",
  "%6Aavascript:alert(1)",
  "vbscript:msgbox(1)",
  "data:text/html,<script>alert(1)</script>",
);

const attack = fc.oneof(
  attackUrl.chain((url) =>
    fc.constantFrom(
      `[x](${url})`,
      `[x](<${url}>)`,
      `<${url}>`,
      `[x][r]\n\n[r]: ${url}`,
      `![x](${url})`,
      `<a href="${url}">x</a>`,
      `<a url="${url}">x</a>`,
      url,
    ),
  ),
  fc.constantFrom(
    "<script>alert(1)</script>",
    "<SCRIPT SRC=//x.io></SCRIPT>",
    "<img src=x onerror=alert(1)>",
    '<iframe src="https://x.io" />',
    '<p onclick="alert(1)">x</p>',
    "<svg onload=alert(1)>",
    "{alert(1)}",
  ),
);

const hostileMarkdown = fc
  .array(fc.oneof(attack, syntax), { minLength: 1, maxLength: 5 })
  .map((parts) => parts.join(""));

const ALLOWED_TAG =
  /^(a|blockquote|br|button|code|div|em|h[1-6]|hr|li|ol|p|path|pre|s|span|strong|svg|u|ul)$/;

const ALLOWED_ATTRIBUTE =
  /^(data-[\w-]+|aria-[\w-]+|class|style|href|target|rel|role|start|type|contentEditable|xmlns|width|height|fill|viewBox|d)$/;

function unsafeParts(html: string): string[] {
  return [...html.matchAll(/<([a-z][\w:-]*)([^>]*)>/gi)].flatMap(
    ([tag, name, attributes]) => {
      const badAttribute = [
        ...attributes.matchAll(/\s([^\s=/]+)(?:="([^"]*)")?/g),
      ].some(([, key, value = ""]) => {
        if (!ALLOWED_ATTRIBUTE.test(key)) return true;
        if (key === "style") return /url\(|expression/i.test(value);
        if (key !== "href") return false;
        const url = value.replace(/[\0-\x20]/g, "");
        return /^[^/?#]*:/.test(url) && !/^(https?|mailto|tel):/i.test(url);
      });
      return badAttribute || !ALLOWED_TAG.test(name) ? [tag] : [];
    },
  );
}

describe("markdown codec under fuzzed input", { timeout: 30_000 }, () => {
  it("deserializes and serializes any string without a throw", () => {
    fc.assert(
      fc.property(anyMarkdown, (markdown) => {
        expect(typeof roundTrip(markdown)).toBe("string");
      }),
      { numRuns: 200 },
    );
  });

  it("is stable after one pass for what the editor can format", () => {
    fc.assert(
      fc.property(editorMarkdown, (markdown) => {
        const once = roundTrip(markdown);

        expect(roundTrip(once)).toBe(once);
      }),
      RUNS,
    );
  });

  it("renders only safe elements, before and after the value is saved twice", () => {
    fc.assert(
      fc.property(hostileMarkdown, (markdown) => {
        expect(unsafeParts(render(markdown))).toEqual([]);
        expect(unsafeParts(render(roundTrip(roundTrip(markdown))))).toEqual([]);
      }),
      { numRuns: 50 },
    );
  });

  it.each([["a two-item empty ordered list", "1. \n1. "]])(
    "renders only safe elements for %s (#1110)",
    (_label, markdown) => {
      expect(unsafeParts(render(markdown))).toEqual([]);
      expect(unsafeParts(render(roundTrip(roundTrip(markdown))))).toEqual([]);
    },
  );

  it.fails.each([
    ["a bare URL before a line break", "https://x.io\na"],
    ["a bare URL before an asterisk", "https://x.io*"],
    ["text after a closing tag", "</script>a@b.co b"],
  ])('is not stable after one pass for %s: "%s" (#858)', (_label, markdown) => {
    const once = roundTrip(markdown);

    expect(roundTrip(once)).toBe(once);
  });
});
