import { createServer, get, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { startProxy, workerFor } from "./proxy";
import { WORKER_HEADER } from "./sandbox";

describe("workerFor", () => {
  it("routes a request to the worker its header names", () => {
    expect(workerFor({ [WORKER_HEADER]: "2" }, 4)).toBe(2);
  });

  it.each([
    ["no header", {}],
    ["a worker the sandbox did not start", { [WORKER_HEADER]: "4" }],
    ["a header that is not a number", { [WORKER_HEADER]: "one" }],
    ["an empty header", { [WORKER_HEADER]: "" }],
    ["a blank header", { [WORKER_HEADER]: " " }],
    ["a negative worker", { [WORKER_HEADER]: "-1" }],
    ["a fractional worker", { [WORKER_HEADER]: "1.5" }],
  ])("refuses %s", (_, headers) => {
    expect(workerFor(headers, 4)).toBeUndefined();
  });
});

describe("startProxy", () => {
  const servers: Server[] = [];
  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise((resolve) => {
            server.closeAllConnections();
            server.close(resolve);
          }),
      ),
    );
  });

  const portOf = (server: Server) => (server.address() as AddressInfo).port;

  it("opens a fresh upstream connection per request, so a socket the app closed while idle is never reused", async () => {
    let connections = 0;
    const app = createServer((_, response) => response.end("ok"));
    app.on("connection", () => {
      connections += 1;
    });
    await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
    servers.push(app);
    const proxy = await startProxy(0, [`http://127.0.0.1:${portOf(app)}`]);
    servers.push(proxy);

    for (const _ of [1, 2, 3]) {
      const response = await fetch(`http://127.0.0.1:${portOf(proxy)}/`, {
        headers: { [WORKER_HEADER]: "0" },
      });
      expect(await response.text()).toBe("ok");
      expect(response.headers.get(WORKER_HEADER)).toBe("0");
    }

    expect(connections).toBe(3);
  });

  it("keeps the browser connection open when it closes the upstream one", async () => {
    const app = createServer((_, response) => response.end("ok"));
    await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
    servers.push(app);
    const proxy = await startProxy(0, [`http://127.0.0.1:${portOf(app)}`]);
    servers.push(proxy);

    const connection = await new Promise<string | undefined>(
      (resolve, reject) => {
        get(
          `http://127.0.0.1:${portOf(proxy)}/`,
          { headers: { [WORKER_HEADER]: "0", connection: "keep-alive" } },
          (response) => {
            response.resume();
            resolve(response.headers.connection);
          },
        ).on("error", reject);
      },
    );

    expect(connection).not.toBe("close");
  });
});
