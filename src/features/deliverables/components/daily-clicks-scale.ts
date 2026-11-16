const STEPS = [1, 2.5, 5];
const MIN_SCALE_MAX = 5;

export function dailyClicksScaleMax(peak: number): number {
  for (let magnitude = 1; ; magnitude *= 10) {
    for (const step of STEPS) {
      const candidate = step * magnitude;
      if (candidate >= MIN_SCALE_MAX && candidate >= peak) return candidate;
    }
  }
}
