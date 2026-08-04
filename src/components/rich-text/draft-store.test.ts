import { describe, expect, it } from "vitest";
import type { DraftStorage } from "@/components/rich-text/draft-store";
import {
  createDraftStore,
  draftStorageKey,
  isDraftStale,
} from "@/components/rich-text/draft-store";

function createFakeStorage(): DraftStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) =>
      data.has(key) ? (data.get(key) as string) : null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}

function createThrowingStorage(): DraftStorage {
  return {
    getItem: () => {
      throw new Error("boom");
    },
    setItem: () => {
      throw new Error("boom");
    },
    removeItem: () => {
      throw new Error("boom");
    },
  };
}

describe("draftStorageKey", () => {
  it("namespaces the key by record, id and field", () => {
    expect(draftStorageKey("campaign", "cmp_1", "brief")).toBe(
      "eggflame:draft:campaign:cmp_1:brief",
    );
  });

  it("isolates keys across different records", () => {
    const a = draftStorageKey("campaign", "cmp_1", "brief");
    const b = draftStorageKey("brand", "cmp_1", "brief");
    expect(a).not.toBe(b);
  });

  it("isolates keys across different ids", () => {
    const a = draftStorageKey("campaign", "cmp_1", "brief");
    const b = draftStorageKey("campaign", "cmp_2", "brief");
    expect(a).not.toBe(b);
  });

  it("isolates keys across different fields", () => {
    const a = draftStorageKey("campaign", "cmp_1", "brief");
    const b = draftStorageKey("campaign", "cmp_1", "internalNotes");
    expect(a).not.toBe(b);
  });
});

describe("isDraftStale", () => {
  it("is stale when the baseline was updated after the draft was saved", () => {
    expect(isDraftStale({ markdown: "x", savedAt: 100 }, 200)).toBe(true);
  });

  it("is not stale when the baseline is older than the draft", () => {
    expect(isDraftStale({ markdown: "x", savedAt: 200 }, 100)).toBe(false);
  });

  it("is not stale on the exact boundary", () => {
    expect(isDraftStale({ markdown: "x", savedAt: 100 }, 100)).toBe(false);
  });
});

describe("createDraftStore", () => {
  it("round trips a write then read", () => {
    const storage = createFakeStorage();
    const store = createDraftStore({ storage, now: () => 12345 });
    const key = draftStorageKey("campaign", "cmp_1", "brief");

    store.write(key, "hello world");

    expect(store.read(key)).toEqual({
      markdown: "hello world",
      savedAt: 12345,
    });
  });

  it("stores the value as JSON on the underlying storage", () => {
    const storage = createFakeStorage();
    const store = createDraftStore({ storage, now: () => 1 });
    const key = draftStorageKey("campaign", "cmp_1", "brief");

    store.write(key, "hello");

    expect(storage.data.get(key)).toBe(
      JSON.stringify({ markdown: "hello", savedAt: 1 }),
    );
  });

  it("clear removes the stored draft", () => {
    const storage = createFakeStorage();
    const store = createDraftStore({ storage, now: () => 1 });
    const key = draftStorageKey("campaign", "cmp_1", "brief");
    store.write(key, "hello");

    store.clear(key);

    expect(store.read(key)).toBeNull();
  });

  it("returns null for a missing key", () => {
    const storage = createFakeStorage();
    const store = createDraftStore({ storage });

    expect(
      store.read(draftStorageKey("campaign", "cmp_1", "brief")),
    ).toBeNull();
  });

  it("returns null for corrupt JSON", () => {
    const storage = createFakeStorage();
    const key = draftStorageKey("campaign", "cmp_1", "brief");
    storage.data.set(key, "not json{{{");
    const store = createDraftStore({ storage });

    expect(store.read(key)).toBeNull();
  });

  it("returns null for JSON missing the expected shape", () => {
    const storage = createFakeStorage();
    const key = draftStorageKey("campaign", "cmp_1", "brief");
    storage.data.set(key, JSON.stringify({ markdown: "hi" }));
    const store = createDraftStore({ storage });

    expect(store.read(key)).toBeNull();
  });

  it("isolates drafts written under different keys", () => {
    const storage = createFakeStorage();
    const store = createDraftStore({ storage, now: () => 1 });
    const campaignKey = draftStorageKey("campaign", "cmp_1", "brief");
    const brandKey = draftStorageKey("brand", "cmp_1", "brief");
    const notesKey = draftStorageKey("campaign", "cmp_1", "internalNotes");

    store.write(campaignKey, "campaign brief");
    store.write(brandKey, "brand brief");
    store.write(notesKey, "notes");

    expect(store.read(campaignKey)?.markdown).toBe("campaign brief");
    expect(store.read(brandKey)?.markdown).toBe("brand brief");
    expect(store.read(notesKey)?.markdown).toBe("notes");
  });

  it("swallows a throwing storage on write, read and clear", () => {
    const storage = createThrowingStorage();
    const store = createDraftStore({ storage, now: () => 1 });
    const key = draftStorageKey("campaign", "cmp_1", "brief");

    expect(() => store.write(key, "hello")).not.toThrow();
    expect(() => store.read(key)).not.toThrow();
    expect(() => store.clear(key)).not.toThrow();
    expect(store.read(key)).toBeNull();
  });

  it("returns null and no-ops when no storage is available", () => {
    const store = createDraftStore({ storage: undefined, now: () => 1 });
    const key = draftStorageKey("campaign", "cmp_1", "brief");

    expect(() => store.write(key, "hello")).not.toThrow();
    expect(store.read(key)).toBeNull();
    expect(() => store.clear(key)).not.toThrow();
  });
});
