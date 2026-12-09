import type { RowData } from "@tanstack/react-table";
import type { Logger } from "pino";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { vi } from "vitest";
import type { ColumnDef } from "@/lib/table-features";

type DeepPartial<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends Date
    ? T
    : T extends string
      ? string
      : T extends number
        ? T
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

export function loggedText(
  logger: Pick<Logger, "debug" | "info" | "warn" | "error">,
): string {
  return [logger.debug, logger.info, logger.warn, logger.error]
    .flatMap((fn) => vi.mocked(fn).mock.calls)
    .map((args) =>
      JSON.stringify(args, (key, value: unknown) => {
        if (key === "email") return undefined;
        if (value instanceof Error) {
          return { message: value.message, stack: value.stack };
        }
        return value;
      }),
    )
    .join("\n");
}

export function selectCellLabel<Row extends RowData>(
  column: ColumnDef<Row>,
  original: Row,
) {
  if (typeof column.cell !== "function") throw new Error("no cell renderer");
  const row = { original, getIsSelected: () => false, toggleSelected() {} };
  const html = renderToString(column.cell({ row } as never) as ReactElement);
  return html
    .match(/<button[^>]*role="checkbox"[^>]*>/)?.[0]
    .match(/aria-label="([^"]*)"/)?.[1];
}
