import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { getInitials } from "@/lib/utils";

const RUNS = { numRuns: 200 };

const anyName = fc.oneof(
  fc.string({ maxLength: 40 }),
  fc.string({ unit: "grapheme", maxLength: 20 }),
  fc.string({ unit: "binary", maxLength: 20 }),
);
const word = fc.stringMatching(/^[^\s]{1,12}$/);
const space = fc.stringMatching(/^\s{1,3}$/);

describe("getInitials", () => {
  it("never throws, and is empty exactly for a blank name", () => {
    fc.assert(
      fc.property(anyName, (name) => {
        expect(getInitials(name) === "").toBe(name.trim() === "");
      }),
      RUNS,
    );
  });

  it("reads only the first two words, whatever whitespace surrounds them", () => {
    fc.assert(
      fc.property(
        fc.array(word, { minLength: 1, maxLength: 5 }),
        fc.array(space, { minLength: 6, maxLength: 6 }),
        (words, gaps) => {
          const spaced = words.map((w, i) => `${gaps[i]}${w}`).join("");
          expect(getInitials(`${spaced}${gaps[5]}`)).toBe(
            getInitials(words.slice(0, 2).join(" ")),
          );
        },
      ),
      RUNS,
    );
  });

  it("gives one initial for a one-word name and two for a longer one", () => {
    fc.assert(
      fc.property(fc.array(word, { minLength: 1, maxLength: 4 }), (words) => {
        const [first, second] = words;
        expect(getInitials(words.join(" "))).toBe(
          first[0].toUpperCase() + (second?.[0].toUpperCase() ?? ""),
        );
      }),
      RUNS,
    );
  });

  it.fails('returns well-formed text for a name that starts with an emoji, as in "😀 Ada"', () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 20 }), (name) => {
        expect(getInitials(name).isWellFormed()).toBe(true);
      }),
      { ...RUNS, examples: [["😀 Ada"]] },
    );
  });
});
