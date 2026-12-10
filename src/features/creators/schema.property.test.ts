import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { channelsSchema } from "@/features/creator-app/schema";
import {
  channelEntrySchema,
  createChannelSchema,
  creatorProfileSchema,
} from "@/features/creators/schema";

const RUNS = { numRuns: 200 };

const hostile = fc.constantFrom(
  "javascript:alert(1)",
  "JAVASCRIPT:alert(1)",
  " javascript:alert(1)",
  "java\tscript:alert(1)",
  "data:text/html,hi",
  "vbscript:msgbox(1)",
  "file:///etc/passwd",
  "ftp://a.example/b",
  "mailto:someone@example.test",
);
const scheme = fc.constantFrom(
  "javascript",
  "data",
  "vbscript",
  "file",
  "ftp",
  "blob",
  "ws",
  "https",
  "http",
);
const rawUrl = fc.oneof(
  hostile,
  fc.string({ maxLength: 40 }),
  fc.webUrl({ withFragments: true, withQueryParameters: true }),
  fc
    .tuple(
      scheme,
      fc.constantFrom(":", "://", ":/"),
      fc.string({ maxLength: 20 }),
    )
    .map(([s, sep, rest]) => `${s}${sep}${rest}`),
);

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") && !!url.hostname
    );
  } catch {
    return false;
  }
}

const linkFields: Array<(url: string) => boolean> = [
  (url) =>
    channelEntrySchema.safeParse({ platform: "other", handle: "a", url })
      .success,
  (url) =>
    createChannelSchema.safeParse({ platform: "other", handle: "a", url })
      .success,
  (url) =>
    channelsSchema.safeParse({
      channels: [{ platform: "other", handle: "a", url }],
    }).success,
  ...(["linkedin", "youtube", "substack"] as const).map(
    (field) => (url: string) =>
      creatorProfileSchema.safeParse({
        organizationId: "org_1",
        name: "Sample",
        slug: "sample",
        [field]: url,
      }).success,
  ),
];

describe("creator link schemas", () => {
  it("accept a link only when it is empty or an http(s) URL with a host", () => {
    fc.assert(
      fc.property(rawUrl, (url) => {
        for (const accepts of linkFields) {
          if (accepts(url)) expect(url === "" || isHttpUrl(url)).toBe(true);
        }
      }),
      RUNS,
    );
  });

  it("accept every web URL and an empty link", () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant(""), fc.webUrl({ withQueryParameters: true })),
        (url) => {
          for (const accepts of linkFields) expect(accepts(url)).toBe(true);
        },
      ),
      RUNS,
    );
  });
});
