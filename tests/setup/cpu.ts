import { type CpuInfo, cpus } from "node:os";

export type CpuSample = {
  at: number;
  cores: CpuInfo["times"][];
  self: NodeJS.CpuUsage;
};

export const sampleCpu = (): CpuSample => ({
  at: performance.now(),
  cores: cpus().map((core) => core.times),
  self: process.cpuUsage(),
});

const total = (times: CpuInfo["times"]) =>
  times.user + times.nice + times.sys + times.idle + times.irq;

export const cpuBetween = (before: CpuSample, after: CpuSample) => {
  let busy = 0;
  let all = 0;
  after.cores.forEach((times, i) => {
    const start = before.cores[i];
    if (!start) return;
    const elapsed = total(times) - total(start);
    all += elapsed;
    busy += elapsed - (times.idle - start.idle);
  });
  const wallMs = after.at - before.at;
  const selfMs =
    (after.self.user -
      before.self.user +
      after.self.system -
      before.self.system) /
    1000;
  return {
    seconds: Math.round(wallMs / 1000),
    hostBusy: all ? Math.round((busy / all) * 100) : 0,
    selfOfOneCore: wallMs ? Math.round((selfMs / wallMs) * 100) : 0,
  };
};
