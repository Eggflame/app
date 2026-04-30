/**
 * Convert a free-form name into a URL-safe lowercase-kebab slug. Strips
 * diacritics, replaces non-alphanumerics with hyphens, collapses runs of
 * hyphens, and trims leading/trailing hyphens.
 */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

/**
 * Resolve a unique slug given a base name and an `isTaken` predicate. Returns
 * `base`, `base-2`, `base-3`, ... — caller decides what "taken" means.
 */
export async function resolveUniqueSlug(
  base: string,
  isTaken: (slug: string) => Promise<boolean>,
): Promise<string> {
  const root = slugify(base) || "untitled";
  let candidate = root;
  let n = 1;
  // Bound the loop defensively; in practice we'd never expect more than a
  // handful of collisions for an admin-created entity.
  while (await isTaken(candidate)) {
    n += 1;
    candidate = `${root}-${n}`;
    if (n > 200) {
      throw new Error(`Could not resolve unique slug for "${base}"`);
    }
  }
  return candidate;
}
