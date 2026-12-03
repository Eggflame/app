import fc from "fast-check";
import { expect } from "vitest";

const sign = (value: number) => Math.sign(value);

export function expectComparatorLaws<T>(
  compare: (a: T, b: T) => number,
  item: fc.Arbitrary<T>,
  numRuns = 200,
): void {
  fc.assert(
    fc.property(item, item, item, (a, b, c) => {
      const ab = compare(a, b);
      const ba = compare(b, a);
      const bc = compare(b, c);
      const ac = compare(a, c);

      expect(Number.isNaN(ab)).toBe(false);
      expect(compare(a, a) === 0).toBe(true);
      expect(sign(ab) + sign(ba) === 0).toBe(true);
      if (ab <= 0 && bc <= 0) expect(ac).toBeLessThanOrEqual(0);
      if (ab === 0) expect(sign(ac) - sign(bc) === 0).toBe(true);
    }),
    { numRuns },
  );
}
