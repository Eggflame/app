import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  cloneDatabase,
  prepareWorkerDatabase,
  refillDatabase,
} from "../../setup/database";
import { withMongo } from "../env";

const name = () => `e2e_${randomUUID().replace(/-/g, "").slice(0, 12)}`;

describe("an e2e worker database refilled from its template", () => {
  it("holds only the template's documents again, and keeps the template's indexes", async () => {
    await withMongo(async (client) => {
      const template = client.db(name());
      const worker = client.db(name());
      try {
        await template
          .collection("user")
          .createIndex({ email: 1 }, { unique: true, name: "email" });
        await template.collection("user").insertOne({ email: "admin@test" });
        await template.createCollection("payout");
        await cloneDatabase(template, worker);

        await worker.collection("user").insertOne({ email: "spec@test" });
        await worker.collection("payout").insertOne({ amount: 1 });
        await worker.collection("created_by_a_spec").insertOne({ left: true });

        await refillDatabase(template, worker);

        expect(
          await worker
            .collection("user")
            .find({}, { projection: { _id: 0 } })
            .toArray(),
        ).toEqual([{ email: "admin@test" }]);
        expect(await worker.collection("payout").countDocuments()).toBe(0);
        expect(
          await worker.collection("created_by_a_spec").countDocuments(),
        ).toBe(0);
        await expect(
          worker.collection("user").insertOne({ email: "admin@test" }),
        ).rejects.toThrow(/duplicate key/);
      } finally {
        await Promise.all([template.dropDatabase(), worker.dropDatabase()]);
      }
    });
  });

  it.each([true, false])(
    "gets fresh FX rates from a template seeded days ago (refill: %s)",
    async (refill) => {
      await withMongo(async (client) => {
        const template = client.db(name());
        const worker = client.db(name());
        try {
          const seededAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
          await template.collection("fx_rate").insertOne({
            base: "EUR",
            rates: { USD: 1.1 },
            fetchedAt: seededAt,
          });
          await cloneDatabase(template, worker);
          const before = Date.now();

          await prepareWorkerDatabase(template, worker, { refill });

          const rate = await worker.collection("fx_rate").findOne({});
          expect(rate?.fetchedAt).toBeInstanceOf(Date);
          expect(rate?.fetchedAt.getTime()).toBeGreaterThanOrEqual(before);
          expect(
            (await template.collection("fx_rate").findOne({}))?.fetchedAt,
          ).toEqual(seededAt);
        } finally {
          await Promise.all([template.dropDatabase(), worker.dropDatabase()]);
        }
      });
    },
  );
});
