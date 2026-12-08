import { describe, expect, it } from "vitest";
import { type CpuSample, cpuBetween } from "./cpu";

const times = (busy: number, idle: number) => ({
  user: busy,
  nice: 0,
  sys: 0,
  idle,
  irq: 0,
});

describe("cpuBetween", () => {
  it("reports the host's busy share across cores and this process's share of one core", () => {
    const before: CpuSample = {
      at: 0,
      cores: [times(0, 0), times(0, 0)],
      self: { user: 0, system: 0 },
    };
    const after: CpuSample = {
      at: 10_000,
      cores: [times(9_000, 1_000), times(5_000, 5_000)],
      self: { user: 1_500_000, system: 500_000 },
    };

    expect(cpuBetween(before, after)).toEqual({
      seconds: 10,
      hostBusy: 70,
      selfOfOneCore: 20,
    });
  });
});
