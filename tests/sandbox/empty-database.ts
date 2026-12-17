import { MongoClient } from "mongodb";
import { lockHolder } from "./e2e-lock";

export const emptyDatabase = async (url: string) => {
  const client = new MongoClient(url);
  try {
    const db = client.db();
    for (const { name, type } of await db
      .listCollections({}, { nameOnly: true })
      .toArray()) {
      if (type === "collection" && !name.startsWith("system.")) {
        await db.collection(name).deleteMany({});
      }
    }
  } finally {
    await client.close();
  }
};

export const dropDatabase = async (url: string) => {
  const client = new MongoClient(url, { serverSelectionTimeoutMS: 2_000 });
  try {
    await client.db().dropDatabase();
  } catch {
  } finally {
    await client.close();
  }
};

/** Drops every database whose name starts with `prefix`. */
export const dropDatabases = async (url: string, prefix: string) => {
  const client = new MongoClient(url, { serverSelectionTimeoutMS: 2_000 });
  try {
    const { databases } = await client
      .db()
      .admin()
      .listDatabases({ nameOnly: true });
    await Promise.all(
      databases
        .filter(({ name }) => name.startsWith(prefix))
        .map(({ name }) => client.db(name).dropDatabase()),
    );
  } catch {
  } finally {
    await client.close();
  }
};

/**
 * Drops the e2e databases of a worktree, unless an e2e run holds `lockFile`:
 * its workers and its template live in them, maybe mid-push.
 */
export const dropE2eDatabases = async (
  url: string,
  prefix: string,
  lockFile: string,
) => {
  if (lockHolder(lockFile) !== undefined) return "kept";
  await dropDatabases(url, prefix);
  return "dropped";
};
