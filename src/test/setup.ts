import { vi } from "vitest";

const worker = globalThis as typeof globalThis & {
  pristineEnv?: NodeJS.ProcessEnv;
};
worker.pristineEnv ??= { ...process.env };

Reflect.deleteProperty(worker, "auth");
Reflect.deleteProperty(worker, "prisma");
Reflect.deleteProperty(worker, "stripe");
vi.useRealTimers();
vi.unstubAllGlobals();
vi.unstubAllEnvs();
for (const key of Object.keys(process.env)) {
  if (!(key in worker.pristineEnv)) delete process.env[key];
}
Object.assign(process.env, worker.pristineEnv);
vi.resetModules();
