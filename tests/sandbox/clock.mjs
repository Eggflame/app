const frozen = Date.parse(process.env.SANDBOX_NOW ?? "");
if (Number.isNaN(frozen)) {
  throw new Error(`SANDBOX_NOW is not a date: "${process.env.SANDBOX_NOW}"`);
}

const RealDate = Date;

globalThis.Date = new Proxy(RealDate, {
  construct: (target, args, newTarget) =>
    Reflect.construct(target, args.length === 0 ? [frozen] : args, newTarget),
  apply: () => new RealDate(frozen).toString(),
  get: (target, key, receiver) =>
    key === "now" ? () => frozen : Reflect.get(target, key, receiver),
});
