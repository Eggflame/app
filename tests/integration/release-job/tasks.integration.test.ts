import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadTasks } from "@/release-tasks";
import { tasksPlanPhase, tasksRunPhase } from "@/scripts/release-task-phases";
import {
  type LoadedTask,
  planDigest,
  planTasks,
  runTasks,
  withTaskDb,
} from "@/scripts/release-tasks";
import { prisma } from "../../helpers/db";
import { withMongo } from "../env";
import { releasablePayout } from "../payouts/scenario";

const LINE_ITEM_INDEX = "payout_lineItemId_unique";
const TRANSFER_INDEX = "payout_stripeTransferId_unique";

const payoutIndexes = () =>
  withMongo(async (client) =>
    (await client.db().collection("payout").indexes()).map(({ name }) => name),
  );

const dropPayoutIndexes = () =>
  withMongo(async (client) => {
    const payout = client.db().collection("payout");
    for (const name of [LINE_ITEM_INDEX, TRANSFER_INDEX]) {
      if (await payout.indexExists(name)) await payout.dropIndex(name);
    }
  });

type LedgerEntry = { _id: string; hash: string; finishedAt: Date };

const ledgerCollection = <T>(
  use: (ledger: import("mongodb").Collection<LedgerEntry>) => Promise<T>,
) =>
  withMongo((client) =>
    use(client.db().collection<LedgerEntry>("release_task")),
  );

const ledger = () =>
  ledgerCollection(async (entries) =>
    (await entries.find().sort({ _id: 1 }).toArray()).map(({ _id }) => _id),
  );

const finished = (id: string, hash: string) =>
  ledgerCollection((entries) =>
    entries.insertOne({ _id: id, hash, finishedAt: new Date() }),
  );

const plan = (tasks: LoadedTask[]) => withTaskDb((db) => planTasks(db, tasks));
const run = (tasks: LoadedTask[], digest: string) =>
  withTaskDb((db) => runTasks(db, tasks, digest));

const approve = async (tasks: LoadedTask[]) => planDigest(await plan(tasks));

const fakeTask = (
  id: string,
  plan: number,
  run: () => Promise<number>,
): LoadedTask => ({
  id,
  hash: "0".repeat(64),
  task: {
    writes: ["payout"],
    change: "updates documents",
    plan: async () => plan,
    run: vi.fn(run),
  },
});

beforeEach(async () => {
  await dropPayoutIndexes();
});

describe("release tasks", () => {
  it("dry-run every pending task without writing, then create both payout indexes after the approval", async () => {
    await releasablePayout();
    const tasks = loadTasks();

    const planned = await plan(tasks);

    expect(planned.map(({ id, change, count }) => [id, change, count])).toEqual(
      [
        ["0001-payout-line-item-index", "creates an index", 1],
        ["0002-payout-transfer-index", "creates an index", 1],
        ["0003-invoice-recipient-email-index", "creates an index", 0],
      ],
    );
    expect(await payoutIndexes()).not.toContain(LINE_ITEM_INDEX);

    await run(tasks, planDigest(planned));

    expect(await payoutIndexes()).toEqual(
      expect.arrayContaining([LINE_ITEM_INDEX, TRANSFER_INDEX]),
    );
    expect(await ledger()).toEqual(tasks.map(({ id }) => id));
  });

  it("plan 0 for an index that is already in place, and record the task", async () => {
    const tasks = loadTasks();
    await run(tasks, await approve(tasks));
    await ledgerCollection((entries) => entries.deleteMany());

    const planned = await plan(tasks);
    expect(planned.map(({ count }) => count)).toEqual([0, 0, 0]);
    await run(tasks, planDigest(planned));
    expect(await ledger()).toEqual(tasks.map(({ id }) => id));
  });

  it("creates the invoice recipient email index on a database that has no such collection yet", async () => {
    await withMongo((client) =>
      client.db().collection("invoice_recipient_email").drop(),
    );
    const [task] = loadTasks().filter(
      ({ id }) => id === "0003-invoice-recipient-email-index",
    );

    expect(await withTaskDb((db) => task.task.plan(db))).toBe(1);
    expect(await withTaskDb((db) => task.task.run(db))).toBe(1);
    expect(await withTaskDb((db) => task.task.plan(db))).toBe(0);
    const indexes = await withMongo((client) =>
      client.db().collection("invoice_recipient_email").indexes(),
    );
    expect(indexes).toContainEqual(
      expect.objectContaining({
        name: "invoice_recipient_email_invoiceId_email_key",
        unique: true,
      }),
    );
  });

  it("No task writes before you approve the dry-run plan of every pending task.", async () => {
    const tasks = loadTasks();

    await expect(run(tasks, "")).rejects.toThrow(/No approved plan digest/);
    await expect(run(tasks, "f".repeat(64))).rejects.toThrow(
      /plan changed since it was approved/,
    );
    const approved = await approve(tasks.slice(0, 1));
    await expect(run(tasks, approved)).rejects.toThrow(
      /plan changed since it was approved/,
    );

    expect(await payoutIndexes()).not.toContain(LINE_ITEM_INDEX);
    expect(await payoutIndexes()).not.toContain(TRANSFER_INDEX);
    expect(await ledger()).toEqual([]);
  });

  it("A finished task never runs again.", async () => {
    const tasks = loadTasks();
    await run(tasks, await approve(tasks));
    await dropPayoutIndexes();

    const planned = await plan(tasks);
    expect(planned).toEqual([]);
    await run(tasks, planDigest(planned));

    expect(await payoutIndexes()).not.toContain(LINE_ITEM_INDEX);
    expect(await payoutIndexes()).not.toContain(TRANSFER_INDEX);
  });

  it("A finished task whose file changed stops the job before any write.", async () => {
    const [first, second] = loadTasks();
    await finished(first.id, "1".repeat(64));
    const pending = fakeTask("0003-later", 0, async () => 0);
    const tasks = [first, second, pending];

    await expect(plan(tasks)).rejects.toThrow(
      `Release task ${first.id} finished, and its file changed since.`,
    );
    await expect(run(tasks, planDigest([]))).rejects.toThrow(
      `Release task ${first.id} finished, and its file changed since.`,
    );

    expect(await payoutIndexes()).not.toContain(TRANSFER_INDEX);
    expect(pending.task.run).not.toHaveBeenCalled();
    expect(await ledger()).toEqual([first.id]);
  });

  it("stop the job before any write when a finished task's file is gone", async () => {
    const [, second] = loadTasks();
    await finished("0000-gone", "1".repeat(64));

    await expect(plan([second])).rejects.toThrow(
      "Release task 0000-gone finished, but its file is gone",
    );
    expect(await payoutIndexes()).not.toContain(TRANSFER_INDEX);
  });

  it("A task whose real count differs from its dry-run count stops, and later tasks do not run.", async () => {
    const [, transferIndex] = loadTasks();
    const miscounted = fakeTask("0001-miscounted", 3, async () => 4);
    const tasks = [miscounted, transferIndex];

    await expect(run(tasks, await approve(tasks))).rejects.toThrow(
      "Release task 0001-miscounted changed 4, but its dry run planned 3. Later tasks did not run.",
    );

    expect(miscounted.task.run).toHaveBeenCalledOnce();
    expect(await payoutIndexes()).not.toContain(TRANSFER_INDEX);
    expect(await ledger()).toEqual([]);
  });

  it("stop at a task that fails, keep it out of the ledger and run no later task", async () => {
    const [, transferIndex] = loadTasks();
    const failing = fakeTask("0001-failing", 1, async () => {
      throw new Error("write refused");
    });
    const tasks = [failing, transferIndex];

    await expect(run(tasks, await approve(tasks))).rejects.toThrow(
      "Release task 0001-failing failed: write refused",
    );
    expect(await payoutIndexes()).not.toContain(TRANSFER_INDEX);
    expect(await ledger()).toEqual([]);
  });

  it("stop with a request for a person when transfers are held by two payouts", async () => {
    const tasks = loadTasks();
    const { campaign } = await releasablePayout();
    for (let i = 0; i < 2; i++) {
      await prisma.payout.create({
        data: {
          campaignId: campaign.campaignId,
          currency: "EUR",
          stripeTransferId: "tr_duplicate",
        },
      });
    }

    await expect(plan(tasks)).rejects.toThrow(
      /Release task 0002-payout-transfer-index failed: .*A person must fix this data by hand\./,
    );
    expect(await payoutIndexes()).not.toContain(TRANSFER_INDEX);
  });

  it("stop with a request for a person when an index of the same name differs", async () => {
    await withMongo((client) =>
      client
        .db()
        .collection("payout")
        .createIndex(
          { lineItemId: 1 },
          { name: LINE_ITEM_INDEX, sparse: true },
        ),
    );

    await expect(plan(loadTasks())).rejects.toThrow(
      /exists with another definition\. A person must fix this data by hand\./,
    );
  });

  it("refuse a database user beyond the tasks' needs before any task runs, and a plan user that may write", async () => {
    const tasks = loadTasks();
    const digest = await approve(tasks);

    await expect(tasksRunPhase(tasks, digest)).rejects.toThrow(
      "may do more than the tasks need: <no authenticated user>",
    );
    await expect(tasksPlanPhase(tasks)).rejects.toThrow(
      /may do more than read/,
    );
    expect(await payoutIndexes()).not.toContain(LINE_ITEM_INDEX);
    expect(await ledger()).toEqual([]);
  });
});
