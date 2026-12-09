import { parseAst } from "vitest/node";

type Node = { type: string; [key: string]: unknown };

const BANNED_LIST = /^`[^`]+`(?:, (?:or )?`[^`]+`)*/;
const BRAND_EXCEPTION = /Exception: brand-facing UI .*? a "([\w ]+)"/;
const TEXT_KEY =
  /^(aria-label|aria-description|alt|title|label|placeholder|description|message|heading|subtitle|header|subject|preview|hint|\w*(Title|Label|Text|Message|Description|Placeholder))$/;
const TEXT_CALL = /^(toast(\.\w+)?|\w*Error)$/;

export interface GlossaryTerm {
  term: string;
  meant: string;
  brandMaySay: boolean;
}

function cellsOf(line: string): string[] {
  return line.split("|").map((cell) => cell.trim());
}

export function bannedTerms(glossary: string): GlossaryTerm[] {
  const rows = glossary.split("\n").map(cellsOf);
  const canonical = new Set(
    rows.flatMap((cells) =>
      [...(cells[1] ?? "").matchAll(/\*\*([^*]+)\*\*/g)].map(([, term]) =>
        term.toLowerCase(),
      ),
    ),
  );
  return rows.flatMap((cells) => {
    const list = cells[3]?.match(BANNED_LIST)?.[0];
    if (!list) return [];
    const brandWord = cells[3].match(BRAND_EXCEPTION)?.[1];
    return [...list.matchAll(/`([^`]+)`/g)]
      .filter(([, term]) => !canonical.has(term.toLowerCase()))
      .map(([, term]) => ({
        term,
        meant: cells[1].replaceAll("*", ""),
        brandMaySay: term === brandWord,
      }));
  });
}

export function setPhrases(glossary: string): string[] {
  const line = glossary.match(
    /^Set phrases that are not synonyms: (.+)$/m,
  )?.[1];
  return [...(line ?? "").matchAll(/`([^`]+)`/g)].map(([, phrase]) => phrase);
}

function isNode(value: unknown): value is Node {
  return typeof (value as Node | null)?.type === "string";
}

function children(node: Node): Node[] {
  return Object.values(node).flat().filter(isNode);
}

function strings(node: unknown): string[] {
  if (!isNode(node)) return [];
  switch (node.type) {
    case "Literal":
      return typeof node.value === "string" ? [node.value] : [];
    case "TemplateLiteral":
      return [
        ...(node.quasis as { value: { cooked: string } }[]).map(
          (quasi) => quasi.value.cooked,
        ),
        ...(node.expressions as Node[]).flatMap(strings),
      ];
    case "ConditionalExpression":
      return [...strings(node.consequent), ...strings(node.alternate)];
    case "LogicalExpression":
    case "BinaryExpression":
      return /^(\?\?|\|\||&&|\+)$/.test(String(node.operator))
        ? [...strings(node.left), ...strings(node.right)]
        : [];
    case "JSXExpressionContainer":
      return strings(node.expression);
    default:
      return [];
  }
}

function nameOf(node: unknown): string {
  if (!isNode(node)) return "";
  if (node.type === "MemberExpression") {
    return `${nameOf(node.object)}.${nameOf(node.property)}`;
  }
  return String(node.name ?? node.value ?? "");
}

function ownText(node: Node, inElement: boolean): string[] {
  switch (node.type) {
    case "JSXText":
      return [String(node.value)];
    case "JSXExpressionContainer":
      return inElement ? strings(node.expression) : [];
    case "JSXAttribute":
      return TEXT_KEY.test(nameOf(node.name)) ? strings(node.value) : [];
    case "Property":
      return TEXT_KEY.test(nameOf(node.key)) ? strings(node.value) : [];
    case "CallExpression":
    case "NewExpression":
      return TEXT_CALL.test(nameOf(node.callee))
        ? (node.arguments as Node[]).flatMap(strings)
        : [];
    case "ReturnStatement":
      return strings(node.argument).filter((text) => /\w \w/.test(text));
    default:
      return [];
  }
}

export function uiText(source: string, lang: "ts" | "tsx"): string[] {
  const found: string[] = [];
  const walk = (node: Node, inElement: boolean) => {
    found.push(...ownText(node, inElement));
    const element = node.type === "JSXElement" || node.type === "JSXFragment";
    for (const child of children(node)) walk(child, element);
  };
  walk(parseAst(source, { lang }) as unknown as Node, false);
  return found.map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean);
}

export function bannedIn(
  text: string,
  terms: GlossaryTerm[],
  phrases: string[],
): GlossaryTerm[] {
  const rest = phrases.reduce(
    (left, phrase) => left.replace(new RegExp(`${phrase}s?`, "gi"), " "),
    text,
  );
  return terms.filter(({ term }) =>
    new RegExp(`(?<![\\w-])${term}s?(?![\\w-])`, "i").test(rest),
  );
}

export function allowedForBrand(file: string, banned: GlossaryTerm): boolean {
  return banned.brandMaySay && /^(app\/brand|features\/brand-app)\//.test(file);
}
