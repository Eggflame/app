import { describe, expect, it } from "vitest";
import { getSortingStateParser } from "./parsers";

type Row = { name: string; createdAt: Date };

describe("getSortingStateParser parse", () => {
  it("parses a well-formed sorting array", () => {
    const parser = getSortingStateParser<Row>(["name", "createdAt"]);
    expect(parser.parse('[{"id":"name","desc":true}]')).toEqual([
      { id: "name", desc: true },
    ]);
  });

  it("parses an empty array", () => {
    expect(getSortingStateParser<Row>(["name"]).parse("[]")).toEqual([]);
  });

  it("parses multiple sort entries in order", () => {
    const parser = getSortingStateParser<Row>(["name", "createdAt"]);
    expect(
      parser.parse(
        '[{"id":"createdAt","desc":false},{"id":"name","desc":true}]',
      ),
    ).toEqual([
      { id: "createdAt", desc: false },
      { id: "name", desc: true },
    ]);
  });

  it("returns null for invalid JSON", () => {
    const parser = getSortingStateParser<Row>(["name"]);
    expect(parser.parse("not json")).toBeNull();
    expect(parser.parse("")).toBeNull();
    expect(parser.parse("[{id:name}]")).toBeNull();
  });

  it("returns null when the JSON does not match the sorting item shape", () => {
    const parser = getSortingStateParser<Row>(["name"]);
    expect(parser.parse('[{"id":"name"}]')).toBeNull();
    expect(parser.parse('[{"id":"name","desc":"true"}]')).toBeNull();
    expect(parser.parse('[{"desc":true}]')).toBeNull();
    expect(parser.parse('{"id":"name","desc":true}')).toBeNull();
    expect(parser.parse("null")).toBeNull();
    expect(parser.parse('"name"')).toBeNull();
  });

  it("rejects the whole result when any single column id is unknown", () => {
    const parser = getSortingStateParser<Row>(["name", "createdAt"]);
    expect(
      parser.parse('[{"id":"name","desc":true},{"id":"secret","desc":false}]'),
    ).toBeNull();
  });

  it("accepts a Set of valid ids as well as an array", () => {
    const fromSet = getSortingStateParser<Row>(new Set(["name"]));
    expect(fromSet.parse('[{"id":"name","desc":false}]')).toEqual([
      { id: "name", desc: false },
    ]);
    expect(fromSet.parse('[{"id":"createdAt","desc":false}]')).toBeNull();
  });

  it("allows any column id when no whitelist is supplied", () => {
    const parser = getSortingStateParser<Row>();
    expect(parser.parse('[{"id":"anything","desc":true}]')).toEqual([
      { id: "anything", desc: true },
    ]);
  });

  it("rejects everything when the whitelist is empty", () => {
    const parser = getSortingStateParser<Row>([]);
    expect(parser.parse('[{"id":"name","desc":true}]')).toBeNull();
    expect(parser.parse("[]")).toEqual([]);
  });

  it("is case sensitive about column ids", () => {
    const parser = getSortingStateParser<Row>(["name"]);
    expect(parser.parse('[{"id":"Name","desc":true}]')).toBeNull();
  });
});

describe("getSortingStateParser serialize", () => {
  it("round-trips through serialize and parse", () => {
    const parser = getSortingStateParser<Row>(["name", "createdAt"]);
    const value = [
      { id: "name" as const, desc: true },
      { id: "createdAt" as const, desc: false },
    ];
    expect(parser.parse(parser.serialize(value))).toEqual(value);
  });

  it("serializes to compact JSON", () => {
    const parser = getSortingStateParser<Row>(["name"]);
    expect(parser.serialize([{ id: "name", desc: true }])).toBe(
      '[{"id":"name","desc":true}]',
    );
  });
});

describe("getSortingStateParser eq", () => {
  const parser = getSortingStateParser<Row>(["name", "createdAt"]);

  it("treats structurally equal arrays as equal", () => {
    expect(
      parser.eq([{ id: "name", desc: true }], [{ id: "name", desc: true }]),
    ).toBe(true);
    expect(parser.eq([], [])).toBe(true);
  });

  it("distinguishes different lengths", () => {
    expect(
      parser.eq(
        [{ id: "name", desc: true }],
        [
          { id: "name", desc: true },
          { id: "createdAt", desc: false },
        ],
      ),
    ).toBe(false);
  });

  it("distinguishes a different desc flag or id", () => {
    expect(
      parser.eq([{ id: "name", desc: true }], [{ id: "name", desc: false }]),
    ).toBe(false);
    expect(
      parser.eq(
        [{ id: "name", desc: true }],
        [{ id: "createdAt", desc: true }],
      ),
    ).toBe(false);
  });

  it("is order sensitive", () => {
    const a = [
      { id: "name" as const, desc: true },
      { id: "createdAt" as const, desc: false },
    ];
    const b = [
      { id: "createdAt" as const, desc: false },
      { id: "name" as const, desc: true },
    ];
    expect(parser.eq(a, b)).toBe(false);
  });
});
