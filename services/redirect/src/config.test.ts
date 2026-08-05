import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";

const KEYS = ["MONGODB_URL", "MONGODB_DB", "PORT"] as const;

const original = new Map(KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const [key, value] of original) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("loadConfig", () => {
  it("reads the Mongo URL, database name and port from the environment", () => {
    process.env.MONGODB_URL = "mongodb://127.0.0.1:27031/eggflame";
    process.env.MONGODB_DB = "eggflame";
    process.env.PORT = "3114";

    expect(loadConfig()).toEqual({
      mongoUrl: "mongodb://127.0.0.1:27031/eggflame",
      databaseName: "eggflame",
      port: 3114,
    });
  });

  it("defaults the port when it is not set", () => {
    process.env.MONGODB_URL = "mongodb://127.0.0.1:27031/eggflame";
    process.env.MONGODB_DB = "eggflame";
    delete process.env.PORT;

    expect(loadConfig().port).toBe(8080);
  });

  it("refuses to start without a Mongo URL or database name", () => {
    process.env.MONGODB_DB = "eggflame";
    delete process.env.MONGODB_URL;
    expect(() => loadConfig()).toThrow(/MONGODB_URL/);

    process.env.MONGODB_URL = "mongodb://127.0.0.1:27031/eggflame";
    delete process.env.MONGODB_DB;
    expect(() => loadConfig()).toThrow(/MONGODB_DB/);
  });

  it("refuses a port that is not a usable integer", () => {
    process.env.MONGODB_URL = "mongodb://127.0.0.1:27031/eggflame";
    process.env.MONGODB_DB = "eggflame";

    for (const port of ["not-a-port", "3114.5", "0", "70000", "-1"]) {
      process.env.PORT = port;
      expect(() => loadConfig()).toThrow(/Invalid PORT/);
    }
  });
});
