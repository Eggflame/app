import type * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { composeRefs } from "./compose-refs";

const NODE = { tag: "div" };

describe("composeRefs", () => {
  it("calls every function ref with the node", () => {
    const a = vi.fn();
    const b = vi.fn();

    composeRefs<typeof NODE>(a, b)(NODE);

    expect(a).toHaveBeenCalledWith(NODE);
    expect(b).toHaveBeenCalledWith(NODE);
  });

  it("assigns the node to object refs", () => {
    const a: React.RefObject<typeof NODE | null> = { current: null };
    const b: React.RefObject<typeof NODE | null> = { current: null };

    composeRefs<typeof NODE>(a, b)(NODE);

    expect(a.current).toBe(NODE);
    expect(b.current).toBe(NODE);
  });

  it("mixes callback refs and object refs", () => {
    const cb = vi.fn();
    const obj: React.RefObject<typeof NODE | null> = { current: null };

    composeRefs<typeof NODE>(cb, obj)(NODE);

    expect(cb).toHaveBeenCalledWith(NODE);
    expect(obj.current).toBe(NODE);
  });

  it("skips null and undefined refs without throwing", () => {
    const obj: React.RefObject<typeof NODE | null> = { current: null };

    expect(() =>
      composeRefs<typeof NODE>(null, undefined, obj)(NODE),
    ).not.toThrow();
    expect(obj.current).toBe(NODE);
  });

  it("returns undefined when no ref returns a cleanup", () => {
    const obj: React.RefObject<typeof NODE | null> = { current: null };

    const plain: React.RefCallback<typeof NODE> = vi.fn();
    expect(composeRefs<typeof NODE>(plain, obj)(NODE)).toBeUndefined();
  });

  it("returns a composed cleanup when any callback ref returns one", () => {
    const cleanup = vi.fn();
    const withCleanup = vi.fn(() => cleanup);

    const composed = composeRefs<typeof NODE>(withCleanup)(NODE);

    expect(typeof composed).toBe("function");
    expect(cleanup).not.toHaveBeenCalled();
    (composed as () => void)();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("nulls out object refs when the composed cleanup runs", () => {
    const cleanup = vi.fn();
    const withCleanup = vi.fn(() => cleanup);
    const obj: React.RefObject<typeof NODE | null> = { current: null };

    const composed = composeRefs<typeof NODE>(withCleanup, obj)(NODE);
    expect(obj.current).toBe(NODE);

    (composed as () => void)();
    expect(obj.current).toBeNull();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("calls cleanup-less callback refs with null when the composed cleanup runs", () => {
    const cleanup = vi.fn();
    const withCleanup = vi.fn(() => cleanup);
    const plain = vi.fn();

    const composed = composeRefs<typeof NODE>(withCleanup, plain)(NODE);
    (composed as () => void)();

    expect(plain).toHaveBeenNthCalledWith(1, NODE);
    expect(plain).toHaveBeenNthCalledWith(2, null);
  });

  it("runs cleanups for every cleanup-returning ref", () => {
    const cleanupA = vi.fn();
    const cleanupB = vi.fn();

    const composed = composeRefs<typeof NODE>(
      () => cleanupA,
      () => cleanupB,
    )(NODE);
    (composed as () => void)();

    expect(cleanupA).toHaveBeenCalledTimes(1);
    expect(cleanupB).toHaveBeenCalledTimes(1);
  });

  it("sets refs in argument order", () => {
    const order: string[] = [];

    composeRefs<typeof NODE>(
      () => {
        order.push("first");
      },
      () => {
        order.push("second");
      },
      () => {
        order.push("third");
      },
    )(NODE);

    expect(order).toEqual(["first", "second", "third"]);
  });

  it("works with zero refs", () => {
    expect(composeRefs<typeof NODE>()(NODE)).toBeUndefined();
  });
});
