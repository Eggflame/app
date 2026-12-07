import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PLACEHOLDER_GLYPH } from "@/components/shared/placeholder";
import type { TableCreator } from "@/features/campaigns/table-creators";
import { CreatorsCell } from "./creators-cell";

const NAMES = [
  "Austin Builds",
  "Amsterdam Eats",
  "Priya Raman",
  "Jonas Weber",
  "Elena Costa",
];

function creators(count: number): TableCreator[] {
  return NAMES.slice(0, count).map((name, index) => ({
    id: `cr_${index}`,
    name,
    image: null,
    channels: [],
  }));
}

function render(count: number) {
  return renderToString(<CreatorsCell creators={creators(count)} />);
}

function avatars(html: string) {
  return html.match(/data-slot="avatar"/g) ?? [];
}

describe("CreatorsCell", () => {
  it("shows every avatar and no chip for up to 3 creators", () => {
    const html = render(3);
    expect(avatars(html)).toHaveLength(3);
    expect(html).not.toContain("+");
  });

  it("shows 3 avatars and a +N chip for the rest", () => {
    const html = render(5);
    expect(avatars(html)).toHaveLength(3);
    expect(html).toMatch(/>\+<!-- -->2<\/span>/);
  });

  it("lets the +N chip grow past the avatar width for large counts", () => {
    const many = Array.from({ length: 103 }, (_, index) => ({
      id: `cr_${index}`,
      name: `Creator ${index}`,
      image: null,
      channels: [],
    }));
    const html = renderToString(<CreatorsCell creators={many} />);
    const chip = html.match(/<span class="([^"]*)">\+<!-- -->100<\/span>/);
    expect(chip?.[1]).toContain("min-w-7");
    expect(chip?.[1]).not.toMatch(/(^|\s)(size|w)-7(\s|$)/);
  });

  it("names every creator for screen readers, the hidden ones too", () => {
    expect(render(5)).toContain(
      'role="img" aria-label="Austin Builds, Amsterdam Eats, Priya Raman, Jonas Weber, Elena Costa"',
    );
  });

  it("falls back to two initials with a deterministic tint when a creator has no image", () => {
    const html = render(2);
    expect(html).toContain(">AB<");
    expect(html).toContain(">AE<");
    expect(html).toContain("--tint:var(--chart-series-5)");
    expect(html).toContain("--tint:var(--chart-series-6)");
    expect(render(2)).toBe(html);
  });

  it("holds no link and no button, so the row click stays the one way in", () => {
    expect(render(5)).not.toMatch(/<a\b|<button\b/);
  });

  it("shows the plain dash when the campaign has no creators", () => {
    expect(render(0)).toContain(PLACEHOLDER_GLYPH);
  });
});
