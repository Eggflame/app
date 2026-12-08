import {
  Agent,
  createServer,
  type IncomingMessage,
  request,
  type Server,
} from "node:http";
import { WORKER_HEADER } from "./sandbox";

export const READY_PATH = "/__e2e/ready";

const HOP_BY_HOP = new Set(["connection", "keep-alive"]);

const endToEnd = (rawHeaders: string[]): string[] =>
  rawHeaders.flatMap((value, i) =>
    i % 2 === 0 && !HOP_BY_HOP.has(value.toLowerCase())
      ? [value, rawHeaders[i + 1] ?? ""]
      : [],
  );

/**
 * Picks the worker a request belongs to. A request without the header fails
 * loudly instead of reaching another worker's database.
 */
export const workerFor = (
  headers: IncomingMessage["headers"],
  workers: number,
): number | undefined => {
  const raw = headers[WORKER_HEADER];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !/^\d+$/.test(value)) return undefined;
  const index = Number(value);
  return index < workers ? index : undefined;
};

/**
 * The public origin of the e2e app. It keeps the Host header, so each app
 * sees the origin it was built for.
 */
export const startProxy = (
  port: number,
  targets: readonly string[],
): Promise<Server> => {
  const agent = new Agent({ keepAlive: false });

  const server = createServer((incoming, outgoing) => {
    if (incoming.url === READY_PATH) {
      outgoing.writeHead(200).end();
      return;
    }

    const index = workerFor(incoming.headers, targets.length);
    if (index === undefined) {
      outgoing
        .writeHead(421)
        .end(
          `no e2e worker for ${WORKER_HEADER}: ${incoming.headers[WORKER_HEADER]}`,
        );
      return;
    }

    const upstream = request(
      `${targets[index]}${incoming.url}`,
      {
        method: incoming.method,
        headers: { ...incoming.headers, connection: "close" },
        agent,
      },
      (response) => {
        outgoing.writeHead(response.statusCode ?? 502, [
          ...endToEnd(response.rawHeaders),
          WORKER_HEADER,
          String(index),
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
