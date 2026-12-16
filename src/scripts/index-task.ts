import { isDeepStrictEqual } from "node:util";
import type { Document } from "mongodb";
import {
  type Db,
  NeedsPerson,
  type ReleaseTask,
} from "@/scripts/release-tasks";

export type IndexSpec = {
  key: Record<string, 1 | -1>;
  name: string;
  unique?: boolean;
  partialFilterExpression?: Document;
};

type Blockers = { blocked: boolean; message: string };

const sameSpec = (existing: Document, wanted: IndexSpec) =>
  isDeepStrictEqual(
    {
      key: { ...existing.key },
      unique: existing.unique ?? false,
      partialFilterExpression: existing.partialFilterExpression ?? null,
    },
    {
      key: wanted.key,
      unique: wanted.unique ?? false,
      partialFilterExpression: wanted.partialFilterExpression ?? null,
    },
  );

const NAMESPACE_NOT_FOUND = 26;

async function existingIndexes(db: Db, collection: string) {
  try {
    return await db.collection(collection).listIndexes().toArray();
  } catch (error) {
    if ((error as { code?: unknown }).code === NAMESPACE_NOT_FOUND) return [];
    throw error;
  }
}

/**
 * A task that creates one index. It plans 0 when the same index is in place,
 * and needs a person when an index of that name differs or when `blockers`
 * finds documents the index would refuse.
 */
export function indexTask(
  collection: string,
  index: IndexSpec,
  blockers: () => Promise<Blockers>,
): ReleaseTask {
  const plan = async (db: Db) => {
    const indexes = await existingIndexes(db, collection);
    const existing = indexes.find(({ name }) => name === index.name);
    if (existing) {
      if (sameSpec(existing, index)) return 0;
      throw new NeedsPerson(
        `The index ${index.name} on ${collection} exists with another definition.`,
      );
    }
    const found = await blockers();
    if (found.blocked) throw new NeedsPerson(found.message);
    return 1;
  };
  return {
    writes: [collection],
    change: "creates an index",
    plan,
    run: async (db) => {
      if ((await plan(db)) === 0) return 0;
      const { key, ...options } = index;
      await db.collection(collection).createIndex(key, options);
      return 1;
    },
  };
}
