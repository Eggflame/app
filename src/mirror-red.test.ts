import { expect, test } from "vitest";

test("fails only in CI", () => {
	expect(process.env.CI).toBeUndefined();
});
