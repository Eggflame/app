/** Convert a free-form name into a URL-safe lowercase-kebab slug. */
function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

/** Resolve a unique slug from a base name via an `isTaken` predicate. Returns `base`, `base-2`, `base-3`, ... */
export async function resolveUniqueSlug(
  base: string,
  isTaken: (slug: string) => Promise<boolean>,
): Promise<string> {
  const root = slugify(base) || "untitled";
  let candidate = root;
  let n = 1;
  while (await isTaken(candidate)) {
    n += 1;
    candidate = `${root}-${n}`;
    if (n > 200) {
      throw new Error("Could not resolve unique slug");
    }
  }
  return candidate;
}
