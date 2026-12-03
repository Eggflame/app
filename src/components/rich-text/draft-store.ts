export type Draft = { markdown: string; savedAt: number };

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function resolveStorage(
  storage: DraftStorage | undefined,
): DraftStorage | null {
  if (storage) {
    return storage;
  }
  if (typeof window === "undefined") {
    return null;
  }
  return window.localStorage;
}

export function draftStorageKey(
  record: string,
  id: string,
  field: string,
): string {
  return `eggflame:draft:${record}:${id}:${field}`;
}

export function isDraftStale(draft: Draft, baselineUpdatedAt: number): boolean {
  return baselineUpdatedAt > draft.savedAt;
}

export function createDraftStore(options?: {
  storage?: DraftStorage;
  now?: () => number;
}): {
  read(key: string): Draft | null;
  write(key: string, markdown: string): void;
  clear(key: string): void;
} {
  const storage = resolveStorage(options?.storage);
  const now = options?.now ?? Date.now;

  return {
    read(key: string): Draft | null {
      if (!storage) {
        return null;
      }
      let raw: string | null;
      try {
        raw = storage.getItem(key);
      } catch {
        return null;
      }
      if (raw === null) {
        return null;
      }
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (
          typeof parsed !== "object" ||
          parsed === null ||
          typeof (parsed as Draft).markdown !== "string" ||
          typeof (parsed as Draft).savedAt !== "number"
        ) {
          return null;
        }
        return parsed as Draft;
      } catch {
        return null;
      }
    },
    write(key: string, markdown: string): void {
      if (!storage) {
        return;
      }
      const draft: Draft = { markdown, savedAt: now() };
      try {
        storage.setItem(key, JSON.stringify(draft));
      } catch {}
    },
    clear(key: string): void {
      if (!storage) {
        return;
      }
      try {
        storage.removeItem(key);
      } catch {}
    },
  };
}

export const draftStore = createDraftStore();

export function clearRichTextDraft(key: string): void {
  draftStore.clear(key);
}
