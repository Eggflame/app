export type RedirectConfig = {
  mongoUrl: string;
  databaseName: string;
  port: number;
};

const DEFAULT_PORT = 8080;

const MAX_PORT = 65535;

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function parsePort(raw: string | undefined): number {
  if (!raw) return DEFAULT_PORT;

  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > MAX_PORT) {
    throw new Error(`Invalid PORT ${raw}, expected an integer 1-${MAX_PORT}`);
  }

  return port;
}

export function loadConfig(): RedirectConfig {
  return {
    mongoUrl: required("MONGODB_URL"),
    databaseName: required("MONGODB_DB"),
    port: parsePort(process.env.PORT),
  };
}
