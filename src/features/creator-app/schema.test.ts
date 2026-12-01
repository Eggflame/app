import { describe, expect, it } from "vitest";
import { channelsSchema } from "./schema";

describe("channelsSchema", () => {
  const channel = { platform: "other" as const, handle: "my channel" };

  it.each(["javascript:alert(1)", "data:text/html,hi"])(
    "rejects a channel url %s",
    (url) => {
      expect(
        channelsSchema.safeParse({ channels: [{ ...channel, url }] }).success,
      ).toBe(false);
    },
  );

  it("accepts an https channel url", () => {
    expect(
      channelsSchema.safeParse({
        channels: [{ ...channel, url: "https://example.com" }],
      }).success,
    ).toBe(true);
  });
});
