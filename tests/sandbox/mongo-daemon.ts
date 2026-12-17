import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { MONGO_REPLICA_SET } from "../setup/sandbox";
import {
  clearSharedMongo,
  idleExpired,
  liveLeases,
  writeSharedMongo,
} from "./shared-mongo";

const port = Number(process.env.SANDBOX_MONGO_PORT);
const idleMs = Number(process.env.SANDBOX_MONGO_IDLE_MINUTES ?? 5) * 60_000;
const CHECK_MS = Number.isFinite(idleMs)
  ? Math.max(50, Math.min(1_000, idleMs / 10))
  : 1_000;

// CI points this at a tmpfs.
const dbRoot = process.env.E2E_MONGO_DB_PATH;
const dbPath = dbRoot && mkdtempSync(path.join(dbRoot, "mongo-"));

const main = async () => {
  const replSet = await MongoMemoryReplSet.create({
    replSet: { name: MONGO_REPLICA_SET, count: 1 },
    instanceOpts: [{ port, ...(dbPath && { dbPath }) }],
  });
  writeSharedMongo({ pid: process.pid, port });
  console.log(`[sandbox-mongo] ready on port ${port}`);

  let lastUsedAt = Date.now();
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    clearSharedMongo(process.pid);
    await replSet.stop();
    if (dbPath) rmSync(dbPath, { recursive: true, force: true });
    process.exit(0);
  };

  setInterval(() => {
    const leases = liveLeases();
    if (leases > 0) lastUsedAt = Date.now();
    else if (idleExpired(lastUsedAt, Date.now(), idleMs, leases)) {
      clearSharedMongo(process.pid);
      if (liveLeases() > 0) {
        writeSharedMongo({ pid: process.pid, port });
        return;
      }
      console.log("[sandbox-mongo] idle, stopping");
      void stop();
    }
  }, CHECK_MS);

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => void stop());
  }
};

main().catch((error) => {
  console.error("[sandbox-mongo] failed to start", error);
  process.exit(1);
});
