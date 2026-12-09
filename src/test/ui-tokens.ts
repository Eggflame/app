export type TokenRule = "palette" | "colour" | "arbitrary";

export const TOKEN_ADVICE: Record<TokenRule, string> = {
  palette:
    "Use a theme token class such as bg-primary, text-muted-foreground or text-destructive (see DESIGN.md).",
  colour:
    "Use a token from src/app/globals.css, or from src/emails/tokens.ts in an email.",
  arbitrary:
    "Use a step of the scale in DESIGN.md, such as text-small, rounded-md or w-30.",
};

const PALETTE =
  /-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|mauve|olive|mist|taupe)-\d{2,3}(?!\d)/;
const BLACK_WHITE =
  /^!?(?:bg|text|border(?:-[trblxyse])?|ring|ring-offset|fill|stroke|from|via|to|outline|divide|shadow|decoration|caret|accent|placeholder)-(?:white|black)(?![\w-])/;
const COLOUR =
  /(?<!url\(|href=")#(?!(?!(\d)\1\1)\d{3,4}(?![\w-]))(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|(?<![a-zA-Z])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([^)"'`]*\)/g;
const NAMED_COLOUR =
  /(?<![\w-])(?:color|background|backgroundColor|borderColor|fill|stroke)(?:: |=)"(?:white|black|red|green|blue|yellow|orange|purple|pink|gr[ae]y)"/g;
const SINGLE_QUOTED = /(?<=^|[([{,?:\s])'([^'\s][^'\n]*)'(?=$|[)\]},;:\s])/gm;
const ARBITRARY = /^!?-?(?:[a-z@][\w@/.]*-)+\[.*\](?:\/[\w.%[\]]+)?!?$/;
const ARBITRARY_PROPERTY = /^!?\[-{0,2}[a-z][a-z-]*:.+\]!?$/;
const NOT_A_SIZE = /(?:^|-)transition-\[[a-z, -]+\]$|-\[var\(--[\w-]+\)\]$/;

function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|\s)\/\/.*$/gm, "$1");
}

function utilityOf(candidate: string): string {
  let depth = 0;
  let start = 0;
  for (let index = 0; index < candidate.length; index++) {
    const char = candidate[index];
    if (char === "[" || char === "(") depth++;
    else if (char === "]" || char === ")") depth--;
    else if (char === ":" && depth === 0) start = index + 1;
  }
  return candidate.slice(start);
}

export function tokenViolations(source: string): Record<TokenRule, string[]> {
  const code = withoutComments(source);
  const candidates = code
    .replace(SINGLE_QUOTED, '"$1"')
    .split(/[\s"`]+/)
    .map((candidate) => ({ candidate, utility: utilityOf(candidate) }));
  const unique = (values: string[]) => [...new Set(values)].sort();
  return {
    palette: unique(
      candidates
        .filter(
          ({ utility }) => PALETTE.test(utility) || BLACK_WHITE.test(utility),
        )
        .map(({ candidate }) => candidate),
    ),
    colour: unique([
      ...[...code.matchAll(COLOUR)].map(([value]) => value),
      ...(code.match(NAMED_COLOUR) ?? []),
    ]),
    arbitrary: unique(
      candidates
        .filter(
          ({ utility }) =>
            (ARBITRARY.test(utility) && !NOT_A_SIZE.test(utility)) ||
            ARBITRARY_PROPERTY.test(utility),
        )
        .map(({ candidate }) => candidate),
    ),
  };
}
