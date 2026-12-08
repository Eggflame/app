import { expect, it } from "vitest";
import { previewPasswordProblems } from "./preview-admin";

it("accepts a password the login form accepts", () => {
  expect(previewPasswordProblems("Preview-Admin-2026")).toEqual([]);
});

it.each([
  ["a hex string with no uppercase or symbol", "4f9a0c3e7b1d2e5f"],
  ["base64 symbols the login form rejects", "Ab3dEf9hIjKlMn+/="],
  ["a trailing newline", "Preview-Admin-2026\n"],
])("rejects %s", (_, password) => {
  expect(previewPasswordProblems(password)).not.toEqual([]);
});
