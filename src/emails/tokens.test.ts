import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { emailColors } from "./tokens";

type Rgb = [number, number, number];

const css = readFileSync(
  new URL("../app/globals.css", import.meta.url),
  "utf8",
);
const lightRoot = css.slice(css.indexOf("\n:root {"), css.indexOf("\n.dark {"));

function token(name: string): string {
  const match = lightRoot.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!match?.[1]) throw new Error(`Token --${name} not found`);
  return match[1].trim();
}

function oklchToRgb(value: string, backdrop: Rgb = [1, 1, 1]): Rgb {
  const match = value.match(
    /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/,
  );
  if (!match) throw new Error(`Not an oklch value: ${value}`);
  const [L, C, H] = [match[1], match[2], match[3]].map(Number) as Rgb;
  const alpha = match[4] === undefined ? 1 : Number(match[4]);
  const hue = (H * Math.PI) / 180;
  const a = C * Math.cos(hue);
  const b = C * Math.sin(hue);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const encode = (x: number) => {
    const c = Math.min(1, Math.max(0, x));
    return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  };
  return linear.map(
    (x, i) => encode(x) * alpha + (backdrop[i] as number) * (1 - alpha),
  ) as Rgb;
}

function toHex(rgb: Rgb): string {
  return `#${rgb
    .map((x) =>
      Math.round(x * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((x) =>
    x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4,
  ) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

function hexToRgb(hex: string): Rgb {
  return [1, 3, 5].map(
    (i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255,
  ) as Rgb;
}

describe("email colours", () => {
  it("match the light theme tokens", () => {
    const card = oklchToRgb(token("card"));
    expect(emailColors).toMatchObject({
      background: toHex(oklchToRgb(token("background"))),
      card: toHex(card),
      foreground: toHex(oklchToRgb(token("foreground"))),
      mutedForeground: toHex(oklchToRgb(token("muted-foreground"))),
      border: toHex(oklchToRgb(token("border"), card)),
      primary: toHex(oklchToRgb(token("primary"))),
      primaryText: toHex(oklchToRgb(token("primary-text"))),
      primaryForeground: toHex(oklchToRgb(token("primary-foreground"))),
    });
  });

  it("keep the primary button text at WCAG AA", () => {
    const ratio = contrast(
      hexToRgb(emailColors.primaryForeground),
      hexToRgb(emailColors.primary),
    );
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it("keep text and links at WCAG AA on the card", () => {
    const card = hexToRgb(emailColors.card);
    for (const color of [
      emailColors.foreground,
      emailColors.mutedForeground,
      emailColors.primaryText,
    ]) {
      expect(contrast(hexToRgb(color), card)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
