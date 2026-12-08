import { describe, expect, it } from "vitest";
import { workerFor } from "./proxy";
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
