import type { Db } from "mongodb";

/**
 * Copies a seeded database with its indexes. A worker's database starts as a
 * clone of the template, so the schema push and the seed run once per run.
 */
export const cloneDatabase = async (from: Db, to: Db) => {
  await to.dropDatabase();
  const collections = await from
    .listCollections({ type: "collection" }, { nameOnly: true })
    .toArray();

  await Promise.all(
    collections
      .filter(({ name }) => !name.startsWith("system."))
      .map(async ({ name }) => {
        const source = from.collection(name);
        const target = await to.createCollection(name);
        const indexes = (await source.indexes()).filter(
          (index) => index.name !== "_id_",
        );
        if (indexes.length) {
          await target.createIndexes(
            indexes.map(({ v: _v, ns: _ns, key, ...options }) => ({
              key,
              ...options,
            })),
          );
        }
        const documents = await source.find().toArray();
        if (documents.length) await target.insertMany(documents);
      }),
  );
};
