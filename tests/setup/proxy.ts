import {
  Agent,
  createServer,
  type IncomingMessage,
  request,
  type Server,
} from "node:http";
import { WORKER_HEADER } from "./sandbox";

const HOP_BY_HOP = new Set(["connection", "keep-alive"]);

const endToEnd = (rawHeaders: string[]): string[] =>
  rawHeaders.flatMap((value, i) =>
    i % 2 === 0 && !HOP_BY_HOP.has(value.toLowerCase())
      ? [value, rawHeaders[i + 1] ?? ""]
      : [],
  );

/**
 * Picks the target of a request: the worker its header names, or the
 * fallback when it has no header. A header that names no worker fails loudly
 * instead of reaching another database.
 */
export const workerFor = (
  headers: IncomingMessage["headers"],
  workers: number,
): number | "fallback" | undefined => {
  const raw = headers[WORKER_HEADER];
  if (raw === undefined) return "fallback";
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !/^\d+$/.test(value)) return undefined;
  const index = Number(value);
  return index < workers ? index : undefined;
};

/**
 * The public origin of the sandbox and the e2e workers. It keeps the Host
 * header, so each app sees the origin it was built for. Without a `fallback`,
 * a request with no worker header fails too.
 */
export const startProxy = (
  port: number,
  { workers, fallback }: { workers: readonly string[]; fallback?: string },
): Promise<Server> => {
  const agent = new Agent({ keepAlive: false });

  const server = createServer((incoming, outgoing) => {
    const index = workerFor(incoming.headers, workers.length);
    const target =
      index === "fallback"
        ? fallback
        : index !== undefined
          ? workers[index]
          : undefined;
    if (target === undefined) {
      outgoing
        .writeHead(421)
        .end(
          `no e2e worker for ${WORKER_HEADER}: ${incoming.headers[WORKER_HEADER]}`,
        );
      return;
    }

    const upstream = request(
      `${target}${incoming.url}`,
      {
        method: incoming.method,
        headers: { ...incoming.headers, connection: "close" },
        agent,
      },
      (response) => {
        outgoing.writeHead(response.statusCode ?? 502, [
          ...endToEnd(response.rawHeaders),
          ...(index === "fallback" ? [] : [WORKER_HEADER, String(index)]),
        ]);
        response.pipe(outgoing);
      },
    );
    upstream.on("error", (error) => {
      console.error(`[e2e] proxy ${incoming.method} ${incoming.url}`, error);
      if (!outgoing.headersSent) outgoing.writeHead(502);
      outgoing.end(String(error));
    });
    incoming.pipe(upstream);
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
};
