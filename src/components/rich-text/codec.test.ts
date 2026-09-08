import { describe, expect, it } from "vitest";

import {
  deserializeMarkdown,
  serializeToMarkdown,
} from "@/components/rich-text/codec";

function roundTrip(markdown: string): string {
  return serializeToMarkdown(deserializeMarkdown(markdown));
}

function assertStableAfterOneNormalization(markdown: string) {
  const once = roundTrip(markdown);
  const twice = serializeToMarkdown(deserializeMarkdown(once));
  expect(twice).toBe(once);
  return once;
}

describe("deserializeMarkdown / serializeToMarkdown round trips", () => {
  it.each([
    ["h1", "# Heading one"],
    ["h2", "## Heading two"],
    ["h3", "### Heading three"],
    ["paragraph", "Just a paragraph of text."],
    ["bold", "**bold text**"],
    ["numbered list", "1. first\n2. second"],
    ["checklist", "* [x] done\n* [ ] not done"],
    ["blockquote", "> a quoted line"],
    ["divider", "***"],
  ])("round trips %s exactly", (_label, markdown) => {
    expect(roundTrip(markdown)).toBe(markdown);
  });

  it.each([
    ["italic", "*italic text*"],
    ["bullet list", "- one\n- two"],
    ["checklist with dash bullets", "- [x] done\n- [ ] not done"],
    ["link", "[eggflame](https://eggflame.com)"],
  ])("is stable after one normalization pass for %s", (_label, markdown) => {
    assertStableAfterOneNormalization(markdown);
  });

  it("keeps the link text and href intact through a round trip", () => {
    const markdown = "[eggflame](https://eggflame.com)";

    const once = roundTrip(markdown);

    expect(once).toContain("[eggflame](https://eggflame.com)");
  });

  it("stabilizes bullet lists onto asterisk bullets", () => {
    expect(roundTrip("- one\n- two")).toBe("* one\n* two");
  });

  it("stabilizes italic onto underscore syntax", () => {
    expect(roundTrip("*italic text*")).toBe("_italic text_");
  });
});

describe("legacy plain text compatibility", () => {
  it("keeps single-newline legacy rows as three distinct lines", () => {
    const markdown = "line1\nline2\nline3";

    const value = deserializeMarkdown(markdown);

    expect(value).toHaveLength(1);
    const [block] = value;
    expect(block.children).toHaveLength(1);
    const [child] = block.children as Array<{ text: string }>;
    expect(child.text).toBe("line1\nline2\nline3");

    const serialized = serializeToMarkdown(value);
    expect(serialized.split("\n")).toHaveLength(3);
  });

  it("is stable after one normalization pass for legacy multi-line text", () => {
    assertStableAfterOneNormalization("line1\nline2\nline3");
  });

  it("preserves blank-line separated legacy paragraphs", () => {
    const markdown = "para one\n\npara two";

    const value = deserializeMarkdown(markdown);

    expect(value).toHaveLength(2);
    expect(roundTrip(markdown)).toBe(markdown);
  });
});

describe("empty normalization", () => {
  it("deserializes an empty string into a single empty paragraph", () => {
    const value = deserializeMarkdown("");

    expect(value).toEqual([{ children: [{ text: "" }], type: "p" }]);
  });

  it("returns a fresh value on every empty deserialize, never a shared instance", () => {
    const first = deserializeMarkdown("");
    const second = deserializeMarkdown("");

    expect(first).not.toBe(second);
    expect(first[0]).not.toBe(second[0]);
  });

  it("serializes a document produced from an empty string back to an empty string", () => {
    expect(serializeToMarkdown(deserializeMarkdown(""))).toBe("");
  });

  it("serializes whitespace-only input to an empty string", () => {
    expect(serializeToMarkdown(deserializeMarkdown("   \n  "))).toBe("");
  });

  it("normalizes multiple blank paragraphs to an empty string", () => {
    const value = [
      { children: [{ text: "" }], type: "p" },
      { children: [{ text: "" }], type: "p" },
    ];

    expect(serializeToMarkdown(value)).toBe("");
  });

  it("normalizes an empty value array to an empty string", () => {
    expect(serializeToMarkdown([])).toBe("");
  });

  it("never returns leading or trailing whitespace", () => {
    const value = deserializeMarkdown("  # Title  \n\nSome text  \n");

    const serialized = serializeToMarkdown(value);

    expect(serialized).toBe(serialized.trim());
    expect(serialized).not.toBe("");
  });
});

describe("serializeToMarkdown with a link at the end of a block", () => {
  const link = {
    children: [{ text: "https://eggflame.com" }],
    type: "a",
    url: "https://eggflame.com",
  };

  it.each([
    ["a trailing space", " "],
    ["an empty trailing text", ""],
  ])("keeps the link clean after %s", (_label, tail) => {
    const markdown = serializeToMarkdown([
      { children: [{ text: "see " }, link, { text: tail }], type: "p" },
    ]);

    expect(markdown).toBe("see https://eggflame.com");
    expect(deserializeMarkdown(markdown)).toEqual([
      { children: [{ text: "see " }, link], type: "p" },
    ]);
  });
});
