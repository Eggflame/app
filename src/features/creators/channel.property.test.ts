import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canDeleteChannel } from "@/features/creators/channel-rules";
import {
  buildChannelUrl,
  detectPlatformFromUrl,
  parseChannelHandleInput,
  resolveChannelUrl,
  safeChannelUrl,
} from "@/features/creators/channel-url";
import { deriveStripeVerified } from "@/features/creators/stripe-verified";
import type { ChannelPlatform } from "@/generated/prisma/enums";

const RUNS = { numRuns: 200 };

const platform = fc.constantFrom<ChannelPlatform>(
  "youtube",
  "instagram",
  "tiktok",
  "twitter",
  "substack",
  "linkedin",
  "other",
);

const hostile = fc.constantFrom(
  "javascript:alert(1)",
  "JaVaScRiPt:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "vbscript:msgbox(1)",
  "file:///etc/passwd",
  "//evil.example/x",
  "https://",
  "http://:80",
  " https://a.b ",
  "ftp://a.b/c",
  "@",
  "@@",
);

const rawInput = fc.oneof(
  fc.string({ maxLength: 60 }),
  fc.string({ unit: "grapheme", maxLength: 40 }),
  hostile,
  fc.webUrl({ withFragments: true, withQueryParameters: true }),
  fc.webUrl().map((url) => url.replace(/^https?:\/\//, "")),
  fc.tuple(fc.webUrl(), fc.string({ maxLength: 12 })).map(([a, b]) => a + b),
);

const handle = fc.stringMatching(/^[A-Za-z0-9_-]{1,24}$/);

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

describe("channel URL sanitization", () => {
  it("safeChannelUrl returns an empty string or an http(s) URL with a host", () => {
    fc.assert(
      fc.property(fc.option(rawInput, { nil: undefined }), (value) => {
        const safe = safeChannelUrl(value);
        expect(safe === "" || isHttpUrl(safe)).toBe(true);
      }),
      RUNS,
    );
  });

  it("buildChannelUrl and resolveChannelUrl only produce http(s) links", () => {
    fc.assert(
      fc.property(
        platform,
        rawInput,
        fc.option(rawInput, { nil: null }),
        (kind, input, stored) => {
          for (const url of [
            buildChannelUrl(kind, input),
            resolveChannelUrl(kind, input, stored),
          ]) {
            if (url !== null) expect(url).toMatch(/^https?:\/\//i);
          }
        },
      ),
      RUNS,
    );
  });

  it.fails("buildChannelUrl only produces parseable URLs (known gap: a bare scheme or a host-less URL comes back as is)", () => {
    fc.assert(
      fc.property(platform, rawInput, (kind, input) => {
        const url = buildChannelUrl(kind, input);
        if (url !== null) expect(isHttpUrl(url)).toBe(true);
      }),
      {
        ...RUNS,
        examples: [
          ["youtube", "http://:80"],
          ["youtube", "https://"],
        ],
      },
    );
  });

  it("parseChannelHandleInput never throws and only links to http(s) URLs", () => {
    fc.assert(
      fc.property(platform, rawInput, (kind, input) => {
        const parsed = parseChannelHandleInput(kind, input);
        if (parsed.url !== null) expect(isHttpUrl(parsed.url)).toBe(true);
      }),
      RUNS,
    );
  });

  it("detectPlatformFromUrl never throws and returns a non-empty handle", () => {
    fc.assert(
      fc.property(rawInput, (input) => {
        const detected = detectPlatformFromUrl(input);
        if (detected !== null) expect(detected.handle).not.toBe("");
      }),
      RUNS,
    );
  });

  it("builds a platform URL that parses back to a handle that builds the same URL", () => {
    fc.assert(
      fc.property(platform, handle, (kind, plain) => {
        const built = buildChannelUrl(kind, plain);
        if (built === null) return;

        const parsed = parseChannelHandleInput(kind, built);
        expect(parsed.url).not.toBeNull();
        expect(buildChannelUrl(kind, parsed.url ?? "")).toBe(parsed.url);
        if (kind !== "other") {
          expect(buildChannelUrl(kind, parsed.handle)?.toLowerCase()).toBe(
            built.toLowerCase(),
          );
        }
      }),
      RUNS,
    );
  });

  it("keeps a plain handle as typed, trimmed, with no link", () => {
    fc.assert(
      fc.property(
        platform,
        handle,
        fc.constantFrom("", " ", "  "),
        (kind, plain, pad) => {
          const parsed = parseChannelHandleInput(kind, `${pad}${plain}${pad}`);
          if (plain.includes(".")) return;
          expect(parsed).toEqual({ handle: plain, url: null });
        },
      ),
      RUNS,
    );
  });
});

describe("channel count rule", () => {
  it("allows deleting a channel exactly when more than one is left", () => {
    fc.assert(
      fc.property(fc.integer({ min: -2, max: 50 }), (count) => {
        expect(canDeleteChannel(count).allowed).toBe(count > 1);
      }),
      RUNS,
    );
  });
});

describe("Stripe Connect verification", () => {
  const requirement = fc.oneof(
    fc.constantFrom("", null, undefined),
    fc.stringMatching(/^[a-z_.]{1,30}$/),
  );
  const input = fc.record({
    isMerchantActive: fc.boolean(),
    isRecipientActive: fc.boolean(),
    currentlyDue: fc.option(fc.array(requirement, { maxLength: 6 }), {
      nil: undefined,
    }),
  });

  const hasPendingAction = (
    due: readonly (string | null | undefined)[] | undefined,
  ) => (due ?? []).some((item) => item != null && item !== "");

  it("is true exactly when both capabilities are active and nothing is due", () => {
    fc.assert(
      fc.property(input, (value) => {
        expect(deriveStripeVerified(value)).toBe(
          value.isMerchantActive &&
            value.isRecipientActive &&
            !hasPendingAction(value.currentlyDue),
        );
      }),
      RUNS,
    );
  });

  it("is never true while one capability is inactive, however empty the requirements", () => {
    fc.assert(
      fc.property(input, fc.boolean(), (value, merchantInactive) => {
        const inactive = merchantInactive
          ? { ...value, isMerchantActive: false }
          : { ...value, isRecipientActive: false };
        expect(deriveStripeVerified({ ...inactive, currentlyDue: [] })).toBe(
          false,
        );
      }),
      RUNS,
    );
  });

  it("ignores the order of requirements and drops no verification by adding blanks", () => {
    fc.assert(
      fc.property(
        input,
        fc.array(fc.constantFrom("", null, undefined)),
        (value, blanks) => {
          const due = value.currentlyDue ?? [];
          expect(
            deriveStripeVerified({
              ...value,
              currentlyDue: [...due].reverse(),
            }),
          ).toBe(deriveStripeVerified(value));
          expect(
            deriveStripeVerified({
              ...value,
              currentlyDue: [...due, ...blanks],
            }),
          ).toBe(deriveStripeVerified({ ...value, currentlyDue: due }));
        },
      ),
      RUNS,
    );
  });

  it("loses verification as soon as one real requirement appears", () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[a-z_.]{1,30}$/),
        input,
        (pending, value) => {
          expect(
            deriveStripeVerified({
              isMerchantActive: true,
              isRecipientActive: true,
              currentlyDue: [...(value.currentlyDue ?? []), pending],
            }),
          ).toBe(false);
        },
      ),
      RUNS,
    );
  });
});
