import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    theme: { text: ["micro", "small"] },
    classGroups: { "text-decoration": ["text-link"] },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const graphemeSegmenter =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

/** The first user-perceived character of a word, never half of one. */
function firstCharacter(word: string | undefined): string {
  if (!word) return "";
  if (graphemeSegmenter) {
    for (const { segment } of graphemeSegmenter.segment(word)) return segment;
    return "";
  }
  return Array.from(word)[0] ?? "";
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = firstCharacter(parts[0]).toUpperCase();
  const last = firstCharacter(parts[1]).toUpperCase();
  return first + last;
}
