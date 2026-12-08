import { expect, it, vi } from "vitest";
import "@/lib/safe-action";
import { currentActor } from "@/test/actor";
import { expectCleanThenDirty } from "./probe";

vi.mock("@/lib/prisma");
vi.mock("@/lib/safe-action");

it(
  "sees nothing from an earlier file, then leaves state behind",
  expectCleanThenDirty,
);

it("keeps the hooks of the shared mocks", () => {
  expect(currentActor().signedIn).toBe(true);
});
