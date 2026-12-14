import { createHash } from "node:crypto";
import { type Db, MongoClient } from "mongodb";
import { logger } from "@/lib/logger";

export type { Db };

export type Change = "creates an index" | "updates documents";

/**
 * A one-off data task, in a numbered file in `src/release-tasks/`. `plan`
 * writes nothing and returns how many things `run` will change; `run` changes
 * only those and returns the real count. Both derive the count from the
 * current data, so a task whose work is already done plans 0.
 */
export type ReleaseTask = {
  writes: readonly string[];
  change: Change;
  plan: (db: Db) => Promise<number>;
  run: (db: Db) => Promise<number>;
};

export type LoadedTask = { id: string; hash: string; task: ReleaseTask };

export type PlannedTask = {
  id: string;
  hash: string;
  change: Change;
  count: number;
};

/** The data needs a person to fix it by hand before the task can run. */
export class NeedsPerson extends Error {
  constructor(message: string) {
    super(`${message} A person must fix this data by hand.`);
    this.name = "NeedsPerson";
  }
}

export const LEDGER_COLLECTION = "release_task";

export const taskHash = (content: string | Buffer) =>
  createHash("sha256").update(content).digest("hex");

type LedgerEntry = { _id: string; hash: string; finishedAt: Date };

const ledger = (db: Db) => db.collection<LedgerEntry>(LEDGER_COLLECTION);

/** Connects to the database that `DATABASE_URL` names, as the tasks see it. */
export async function withTaskDb<T>(use: (db: Db) => Promise<T>) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  const client = await MongoClient.connect(url);
  try {
    return await use(client.db());
  } finally {
    await client.close();
  }
}

async function checkLedger(db: Db, tasks: LoadedTask[]) {
  const finished = await ledger(db).find().toArray();
  for (const { _id: id, hash } of finished) {
    const task = tasks.find((loaded) => loaded.id === id);
    if (!task) {
      throw new Error(
        `Release task ${id} finished, but its file is gone from src/release-tasks/. Restore the file unchanged.`,
      );
    }
    if (task.hash !== hash) {
      throw new Error(
        `Release task ${id} finished, and its file changed since. Restore the file and put the change in a new task.`,
      );
    }
  }
  const done = new Set(finished.map(({ _id }) => _id));
  return tasks.filter(({ id }) => !done.has(id));
}

const withTask = (id: string, error: unknown) =>
  new Error(
    `Release task ${id} failed: ${error instanceof Error ? error.message : String(error)}`,
    { cause: error },
  );

/** Checks the ledger, then dry-runs every pending task. Writes nothing. */
export async function planTasks(
  db: Db,
  tasks: LoadedTask[],
): Promise<PlannedTask[]> {
  const pending = await checkLedger(db, tasks);
  const planned: PlannedTask[] = [];
  for (const { id, hash, task } of pending) {
    let count: number;
    try {
      count = await task.plan(db);
    } catch (error) {
      throw withTask(id, error);
    }
    if (!Number.isInteger(count) || count < 0) {
      throw new Error(`Release task ${id} planned ${count}, not a count.`);
    }
    planned.push({ id, hash, change: task.change, count });
  }
  return planned;
}

export const planDigest = (planned: PlannedTask[]) =>
  createHash("sha256")
    .update(
      JSON.stringify(
        planned.map(({ id, hash, change, count }) => [id, hash, change, count]),
      ),
    )
    .digest("hex");

export const DIGEST = /^[0-9a-f]{64}$/;

/**
 * Runs the pending tasks of the approved plan, in order. Dry-runs them again
 * first and writes nothing when that plan's digest is not the approved one.
 * Stops at the first task that fails or changes another count than it
 * planned; that task stays out of the ledger and later tasks do not run.
 */
export async function runTasks(
  db: Db,
  tasks: LoadedTask[],
  approvedDigest: string,
): Promise<PlannedTask[]> {
  if (!DIGEST.test(approvedDigest)) {
    throw new Error(
      "No approved plan digest. Release tasks run only after the approval of the release-plan job's plan.",
    );
  }
  const planned = await planTasks(db, tasks);
  if (planDigest(planned) !== approvedDigest) {
    throw new Error(
      "The plan changed since it was approved, so no task ran. Re-run all jobs of the workflow and approve the new plan.",
    );
  }
  for (const step of planned) {
    const loaded = tasks.find(({ id }) => id === step.id);
    if (!loaded) throw new Error(`Release task ${step.id} is not loaded.`);
    let count: number;
    try {
      count = await loaded.task.run(db);
    } catch (error) {
      throw withTask(step.id, error);
    }
    if (count !== step.count) {
      throw new Error(
        `Release task ${step.id} changed ${count}, but its dry run planned ${step.count}. Later tasks did not run. A person must check the data before the next release.`,
      );
    }
    await ledger(db).insertOne({
      _id: step.id,
      hash: step.hash,
      finishedAt: new Date(),
    });
    logger.info(
      { task: step.id, change: step.change, count },
      "Release task finished",
    );
  }
  return planned;
}
