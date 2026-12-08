import { startFakeServices } from "./fake-services";

const port = Number(process.argv[2] ?? 3112);

void startFakeServices(port).then((services) => {
  console.log(`Fake services listen on http://127.0.0.1:${port}`);
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      void services.stop().finally(() => process.exit(0));
    });
  }
});
