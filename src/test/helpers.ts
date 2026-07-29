import { vi } from "vitest";

type DeepPartial<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends Date
    ? T
    : T extends string
      ? string
      : T extends Array<infer U>
        ? Array<DeepPartial<U>>
        : T extends object
          ? { [K in keyof T]?: DeepPartial<T[K]> | null } & Record<
              string,
              unknown
            >
          : T;

type AsyncFn = (...args: never[]) => Promise<unknown>;

export function resolve<F extends AsyncFn>(
  fn: F,
  value: DeepPartial<Awaited<ReturnType<F>>> | null,
): void {
  vi.mocked(fn).mockResolvedValue(value as never);
}

export function reject<F extends AsyncFn>(fn: F, error: unknown): void {
  vi.mocked(fn).mockRejectedValue(error);
}
