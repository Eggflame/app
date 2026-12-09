import { expect, test } from "@playwright/test";

test("fails on purpose to prove the e2e tier fails the gate", () => {
  expect(1).toBe(2);
});
