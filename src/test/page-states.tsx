import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";

export type RenderedState<F> = { name: string; facts: F; html: string };

export type ServerRefusal<F> = {
  action: string | RegExp;
  refuses: (facts: F) => string | null;
};

type Rule<F> = (state: RenderedState<F>, text: string) => string | null;

export function renderState<F>(
  name: string,
  facts: F,
  element: ReactElement,
  { searchParams }: { searchParams?: string } = {},
): RenderedState<F> {
  const tree =
    searchParams === undefined ? (
      element
    ) : (
      <NuqsTestingAdapter searchParams={searchParams}>
        {element}
      </NuqsTestingAdapter>
    );
  return { name, facts, html: renderToString(tree).replace(/<!-- -->/g, "") };
}

export async function renderStates<F>(
  facts: F[],
  render: (facts: F) => Promise<RenderedState<F>>,
): Promise<RenderedState<F>[]> {
  const states: RenderedState<F>[] = [];
  for (const f of facts) states.push(await render(f));
  return states;
}

export function product<T extends Record<string, readonly unknown[]>>(
  axes: T,
): { [K in keyof T]: T[K][number] }[] {
  return Object.entries(axes).reduce<Record<string, unknown>[]>(
    (rows, [key, values]) =>
      rows.flatMap((row) => values.map((value) => ({ ...row, [key]: value }))),
    [{}],
  ) as { [K in keyof T]: T[K][number] }[];
}

export function visibleText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

const BROKEN = ["undefined", "NaN", "null", "[object Object]", "Invalid Date"];

export function brokenText(html: string): string[] {
  const text = visibleText(html);
  return BROKEN.filter((word) =>
    new RegExp(`(^|\\W)${word.replace(/[[\]]/g, "\\$&")}(\\W|$)`).test(text),
  );
}

const CONTROL =
  /<button\b([^>]*)>([\s\S]*?)<\/button>|<div role="menuitem"([^>]*)>([\s\S]*?)<\/div>/g;
const DISABLED = /\sdisabled=|\saria-disabled="true"|\sdata-disabled/;

export function offeredActions(html: string): string[] {
  return [...html.matchAll(CONTROL)]
    .filter((match) => !DISABLED.test(match[1] ?? match[3] ?? ""))
    .map((match) => visibleText(match[2] ?? match[4] ?? ""))
    .filter(Boolean);
}

const offers = (label: string, action: string | RegExp) =>
  typeof action === "string"
    ? label === action || label.startsWith(`${action} `)
    : action.test(label);

export function refusedOffers<F>(
  states: RenderedState<F>[],
  refusals: ServerRefusal<F>[],
): string[] {
  const offered = states.map((state) => ({
    state,
    labels: offeredActions(state.html),
  }));
  return refusals.flatMap(({ action, refuses }) => {
    const offering = offered.flatMap(({ state, labels }) => {
      const label = labels.find((l) => offers(l, action));
      return label ? [{ state, label }] : [];
    });
    if (offering.length === 0)
      return [
        `no state offers ${typeof action === "string" ? `"${action}"` : action}: match the label the page shows, or drop the refusal`,
      ];
    return offering.flatMap(({ state, label }) => {
      const reason = refuses(state.facts);
      return reason
        ? [
            `${state.name}: offers "${label}", which the server refuses: ${reason}`,
          ]
        : [];
    });
  });
}

export function checkStates<F>(
  states: RenderedState<F>[],
  { refusals, rules = [] }: { refusals: ServerRefusal<F>[]; rules?: Rule<F>[] },
): string[] {
  const broken = states.flatMap((state) => {
    const words = brokenText(state.html);
    return words.length ? [`${state.name}: shows ${words.join(", ")}`] : [];
  });
  const ruled = states.flatMap((state) => {
    const text = visibleText(state.html);
    return rules.flatMap((rule) => {
      const problem = rule(state, text);
      return problem ? [`${state.name}: ${problem}`] : [];
    });
  });
  return [...broken, ...refusedOffers(states, refusals), ...ruled];
}
