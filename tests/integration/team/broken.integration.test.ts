import { expect, it } from "vitest";

it("fails on purpose to prove the integration tier fails the gate", () => {
  expect(1).toBe(2);
});
