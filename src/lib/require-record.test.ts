import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireAdmin } from "@/lib/auth-helpers";
import { requireRecord } from "@/lib/require-record";

vi.mock("@/lib/auth-helpers", () => ({ requireAdmin: vi.fn() }));

const ID = "a".repeat(24);

beforeEach(() => vi.resetAllMocks());

describe("requireRecord", () => {
  it("looks the record up while the admin check still runs", async () => {
    let allow = () => {};
    vi.mocked(requireAdmin).mockReturnValue(
      new Promise((done) => {
        allow = () => done(undefined as never);
      }),
    );
    const find = vi.fn().mockResolvedValue({ id: ID });

    const check = requireRecord([ID], find);
    expect(find).toHaveBeenCalled();
    allow();
    await check;
  });

  it.each([
    ["a record", () => Promise.resolve({ id: ID })],
    ["no record", () => Promise.resolve(null)],
    ["a failed lookup", () => Promise.reject(new Error("db down"))],
  ])("gives a non-admin the same answer with %s", async (_, find) => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("not an admin"));
    await expect(requireRecord([ID], find)).rejects.toThrow("not an admin");
  });

  it("does not query a malformed id", async () => {
    const find = vi.fn();
    await expect(requireRecord(["nope"], find)).rejects.toThrow("404");
    expect(find).not.toHaveBeenCalled();
  });
});
