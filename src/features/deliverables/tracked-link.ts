import { customAlphabet } from "nanoid";
import { requireShortLinkBaseUrl } from "@/config/app";

/** Lowercase alphanumerics minus the vowels, so a slug can never spell a word. */
export const TRACKED_LINK_ALPHABET = "0123456789bcdfghjklmnpqrstvwxyz";

export const TRACKED_LINK_SLUG_LENGTH = 8;

/**
 * Paths the redirect service owns. None of them can collide with an 8-character
 * slug, but the generator checks them anyway so shortening the slug later stays
 * a safe change.
 */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "health",
  "favicon.ico",
  "robots.txt",
]);

const nextSlug = customAlphabet(
  TRACKED_LINK_ALPHABET,
  TRACKED_LINK_SLUG_LENGTH,
);

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug);
}

export function generateTrackedLinkSlug(): string {
  let slug = nextSlug();
  while (isReservedSlug(slug)) {
    slug = nextSlug();
  }
  return slug;
}

export function trackedLinkUrl(slug: string): string {
  return `${requireShortLinkBaseUrl()}/${slug}`;
}

export type TrackedLinkSummary = {
  slug: string;
  destinationUrl: string;
  shortUrl: string;
  expiresAt: Date | null;
};
