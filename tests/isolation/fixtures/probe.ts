import { expect, vi } from "vitest";
import { db } from "@/lib/prisma";
import { currentActor, setActor } from "@/test/actor";
import { moduleState } from "./state";

const worker = globalThis as typeof globalThis & {
  auth?: unknown;
  prisma?: unknown;
  stripe?: unknown;
  stubbed?: string;
};

export async function expectCleanThenDirty() {
  expect(moduleState).toEqual([]);
  expect(vi.mocked(db.user.findMany).mock.calls).toEqual([]);
  expect(await db.user.findMany()).toBeUndefined();
  expect(currentActor().signedIn).toBe(true);
  expect(process.env.LEAKED).toBeUndefined();
  expect(process.env.LEAKED_STUB).toBeUndefined();
  expect(worker.stubbed).toBeUndefined();
  expect(worker.auth).toBeUndefined();
  expect(worker.stripe).toBeUndefined();
  expect(worker.prisma).toBeUndefined();
  expect(vi.isFakeTimers()).toBe(false);

  moduleState.push("dirty");
  worker.auth = "dirty";
  worker.stripe = "dirty";
  worker.prisma = "dirty";
  vi.mocked(db.user.findMany).mockResolvedValue([]);
  setActor({ signedIn: false });
  process.env.LEAKED = "dirty";
  vi.stubEnv("LEAKED_STUB", "dirty");
  vi.stubGlobal("stubbed", "dirty");
  vi.useFakeTimers();
}
