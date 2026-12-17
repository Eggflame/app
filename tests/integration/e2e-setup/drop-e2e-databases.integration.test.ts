import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startTimeOf } from "../../sandbox/e2e-lock";
import { dropE2eDatabases } from "../../sandbox/empty-database";
import { DATABASE_URL, withMongo } from "../env";

const dir = mkdtempSync(path.join(tmpdir(), "e2e-drop-"));
const lockFile = path.join(dir, "e2e.pid");

afterEach(() => rmSync(lockFile, { force: true }));

const names = async (prefix: string) =>
  withMongo(async (client) =>
    (await client.db().admin().listDatabases({ nameOnly: true })).databases
      .map(({ name }) => name)
      .filter((name) => name.startsWith(prefix)),
  );

const seed = async () => {
  const prefix = `e2e_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  await withMongo(async (client) => {
    await client.db(prefix).collection("user").insertOne({ worker: 0 });
    await client
      .db(`${prefix}_template`)
      .collection("ready")
      .insertOne({ ready: true });
  });
  return prefix;
};

describe("the e2e databases when the sandbox stops", () => {
  it("are kept while an e2e run holds the lock", async () => {
    const prefix = await seed();
    writeFileSync(lockFile, `${process.ppid} ${startTimeOf(process.ppid)}`);

    expect(await dropE2eDatabases(DATABASE_URL, prefix, lockFile)).toBe("kept");
    expect(await names(prefix)).toHaveLength(2);

    rmSync(lockFile);
    await dropE2eDatabases(DATABASE_URL, prefix, lockFile);
  });

  it("are dropped when no e2e run holds the lock", async () => {
    const prefix = await seed();

    expect(await dropE2eDatabases(DATABASE_URL, prefix, lockFile)).toBe(
      "dropped",
    );
    expect(await names(prefix)).toEqual([]);
  });
});
