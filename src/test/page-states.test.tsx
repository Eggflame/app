import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  brokenText,
  checkStates,
  offeredActions,
  product,
  refusedOffers,
  renderState,
} from "@/test/page-states";

const page = (facts: { locked: boolean }) =>
  renderState(
    facts.locked ? "locked" : "open",
    facts,
    <main>
      <button type="button">Release €600.00</button>
      <button type="button" disabled>
        Approve
      </button>
      <div role="menuitem" tabIndex={-1} aria-disabled="true">
        Void invoice
      </div>
      <div role="menuitem" tabIndex={-1}>
        Undo approval
      </div>
      <a href="/x">Open campaign</a>
    </main>,
  );

const lockRefuses = (f: { locked: boolean }) => (f.locked ? "locked" : null);

const SRC = join(process.cwd(), "src");

const skipsTheSharedRule = (source: string) =>
  !/\bcheckStates\(/.test(source) ||
  !/from "@\/test\/page-states"/.test(source);

describe("page state rules", () => {
  it("runs the shared rule in every page state test", () => {
    const stateTests = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => file.endsWith(".states.test.tsx"));
    expect(stateTests.length).toBeGreaterThan(0);
    expect(
      stateTests
        .filter((file) =>
          skipsTheSharedRule(readFileSync(join(SRC, file), "utf8")),
        )
        .map(
          (file) =>
            `src/${file} does not run checkStates from @/test/page-states. Check its states with it, and list the server refusals of the actions the page offers.`,
        ),
    ).toEqual([]);
  });

  it("finds a state test that skips the shared rule", () => {
    expect(
      skipsTheSharedRule('import { renderState } from "@/test/page-states";'),
    ).toBe(true);
    expect(
      skipsTheSharedRule(
        'import { checkStates } from "@/test/page-states";\ncheckStates(states, { refusals });',
      ),
    ).toBe(false);
  });

  it("lists only enabled buttons and menu items as offered", () => {
    expect(offeredActions(page({ locked: false }).html)).toEqual([
      "Release €600.00",
      "Undo approval",
    ]);
  });

  it("reports an offered action only in a state the server refuses", () => {
    const states = [page({ locked: false }), page({ locked: true })];
    expect(
      refusedOffers(states, [
        { action: "Release", refuses: lockRefuses },
        { action: /^Undo/, refuses: lockRefuses },
      ]),
    ).toEqual([
      'locked: offers "Release €600.00", which the server refuses: locked',
      'locked: offers "Undo approval", which the server refuses: locked',
    ]);
  });

  it("ignores disabled controls and refuses a label no state offers", () => {
    const states = [page({ locked: true })];
    expect(
      refusedOffers(states, [
        { action: "Approve", refuses: lockRefuses },
        { action: "Void invoice", refuses: lockRefuses },
      ]),
    ).toEqual([
      'no state offers "Approve": match the label the page shows, or drop the refusal',
      'no state offers "Void invoice": match the label the page shows, or drop the refusal',
    ]);
  });

  it("flags text that leaked from a missing value", () => {
    expect(brokenText("<p>Total NaN, due undefined</p>")).toEqual([
      "undefined",
      "NaN",
    ]);
    expect(brokenText("<p>Nullable, undefinedness</p>")).toEqual([]);
    const state = renderState("s", {}, <p>Paid on Invalid Date</p>);
    expect(checkStates([state], { refusals: [] })).toEqual([
      "s: shows Invalid Date",
    ]);
  });

  it("builds every combination of the axes", () => {
    expect(product({ a: [1, 2], b: ["x", "y"] })).toEqual([
      { a: 1, b: "x" },
      { a: 1, b: "y" },
      { a: 2, b: "x" },
      { a: 2, b: "y" },
    ]);
  });
});
