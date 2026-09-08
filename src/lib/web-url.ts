import { z } from "zod";

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

export function normalizeWebUrl(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === "" || HAS_SCHEME.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function webUrlSchema(error: string) {
  return z
    .string()
    .transform(normalizeWebUrl)
    .pipe(z.url({ protocol: /^https?$/, hostname: /\./, error }));
}
