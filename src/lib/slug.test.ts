import { describe, expect, it } from "vitest";
import { resolveUniqueSlug } from "./slug";

const neverTaken = async () => false;
const takenSet =
  (taken: Set<string>) =>
  async (slug: string): Promise<boolean> =>
    taken.has(slug);

describe("resolveUniqueSlug", () => {
  it("returns the slugified root when not taken", async () => {
    expect(await resolveUniqueSlug("Cool Brand", neverTaken)).toBe(
      "cool-brand",
    );
  });

  it("numbers conflicts starting from -2", async () => {
    const taken = new Set(["acme", "acme-2"]);
    expect(await resolveUniqueSlug("Acme", takenSet(taken))).toBe("acme-3");
  });

  it("falls back to 'untitled' when the input slugifies to empty", async () => {
    expect(await resolveUniqueSlug("!!! ???", neverTaken)).toBe("untitled");
    expect(await resolveUniqueSlug("", neverTaken)).toBe("untitled");
  });

  it("lowercases, replaces non-alphanumerics with '-', collapses repeats, and trims edges", async () => {
    expect(await resolveUniqueSlug("  Hello, WORLD!! ", neverTaken)).toBe(
      "hello-world",
    );
  });

  it("strips diacritics via NFKD normalisation", async () => {
    expect(await resolveUniqueSlug("über café", neverTaken)).toBe("uber-cafe");
  });

  it("throws if it can't find a unique slug within 200 attempts (load-bearing safety net)", async () => {
    const alwaysTaken = async () => true;
    await expect(
      resolveUniqueSlug("jo@devletters.io", alwaysTaken),
    ).rejects.toThrow(/^Could not resolve unique slug$/);
  });
});
