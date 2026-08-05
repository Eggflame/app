import { serve } from "@hono/node-server";
import { MongoClient } from "mongodb";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createLinkLookup } from "./links.ts";

const config = loadConfig();

const client = new MongoClient(config.mongoUrl);
await client.connect();

const app = createApp(createLinkLookup(client.db(config.databaseName)));

const server = serve(
  { fetch: app.fetch, port: config.port, hostname: "0.0.0.0" },
  (info) => {
    console.log(`[redirect] listening on port ${info.port}`);
  },
);

let stopping = false;

const shutdown = (): void => {
  if (stopping) return;
  stopping = true;

  console.log("[redirect] shutting down");
  server.close(() => {
    void client.close().then(() => process.exit(0));
  });
};

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, shutdown);
}
