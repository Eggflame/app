import { createServer, get, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { startProxy, workerFor } from "./proxy";
import { WORKER_HEADER } from "./sandbox";

describe("workerFor", () => {
  it("routes a request to the worker its header names", () => {
    expect(workerFor({ [WORKER_HEADER]: "2" }, 4)).toBe(2);
  });

  it("sends a request without the header to the fallback", () => {
    expect(workerFor({}, 4)).toBe("fallback");
  });

  it.each([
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
    const proxy = await startProxy(0, {
      workers: [`http://127.0.0.1:${portOf(app)}`],
    });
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

  const listen = async (body: string) => {
    const app = createServer((_, response) => response.end(body));
    await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
    servers.push(app);
    return `http://127.0.0.1:${portOf(app)}`;
  };

  it("sends a request without the header to the sandbox's own app, and one with it to the worker", async () => {
    const proxy = await startProxy(0, {
      workers: [await listen("worker")],
      fallback: await listen("sandbox"),
    });
    servers.push(proxy);
    const url = `http://127.0.0.1:${portOf(proxy)}/`;

    const plain = await fetch(url);
    expect(await plain.text()).toBe("sandbox");
    expect(plain.headers.get(WORKER_HEADER)).toBeNull();
    const worker = await fetch(url, { headers: { [WORKER_HEADER]: "0" } });
    expect(await worker.text()).toBe("worker");
  });

  it("refuses a request without the header when there is no fallback", async () => {
    const proxy = await startProxy(0, { workers: [await listen("worker")] });
    servers.push(proxy);

    const response = await fetch(`http://127.0.0.1:${portOf(proxy)}/`);

    expect(response.status).toBe(421);
  });

  it("keeps the browser connection open when it closes the upstream one", async () => {
    const app = createServer((_, response) => response.end("ok"));
    await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
    servers.push(app);
    const proxy = await startProxy(0, {
      workers: [`http://127.0.0.1:${portOf(app)}`],
    });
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
