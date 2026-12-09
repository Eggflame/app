import { MongoClient } from "mongodb";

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
