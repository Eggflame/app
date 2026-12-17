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

const collectionNames = async (db: Db) =>
  (
    await db
      .listCollections({ type: "collection" }, { nameOnly: true })
      .toArray()
  )
    .map(({ name }) => name)
    .filter((name) => !name.startsWith("system."));

/**
 * Brings a clone of `from` back to its documents. Its indexes stay, so this is
 * only right when `to` was cloned from the same template.
 */
export const refillDatabase = async (from: Db, to: Db) => {
  await Promise.all(
    (await collectionNames(to)).map((name) =>
      to.collection(name).deleteMany({}),
    ),
  );
  await Promise.all(
    (await collectionNames(from)).map(async (name) => {
      const documents = await from.collection(name).find().toArray();
      if (documents.length) await to.collection(name).insertMany(documents);
    }),
  );
};

/**
 * A fresh database for one worker. The template's FX rates get a new
 * `fetchedAt`, because the app fetches live rates once they are a day old and
 * the template lives for days.
 */
export const prepareWorkerDatabase = async (
  template: Db,
  worker: Db,
  { refill }: { refill: boolean },
) => {
  await (refill
    ? refillDatabase(template, worker)
    : cloneDatabase(template, worker));
  await worker
    .collection("fx_rate")
    .updateMany({}, { $set: { fetchedAt: new Date() } });
};
