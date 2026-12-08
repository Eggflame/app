import { serve } from "@hono/node-server";
import { MongoClient } from "mongodb";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createLinkLookup } from "./links.ts";

const SERVER_SELECTION_TIMEOUT_MS = 3000;

const config = loadConfig();

const client = new MongoClient(config.mongoUrl, {
  serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
});

const app = createApp(createLinkLookup(client.db(config.databaseName)));

const server = serve(
  { fetch: app.fetch, port: config.port, hostname: "0.0.0.0" },
  (info) => {
    console.log(`[redirect] listening on port ${info.port}`);
  },
);

void client.connect().catch(() => {
  console.log("[redirect] database unreachable at startup, connecting lazily");
});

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
// probe
