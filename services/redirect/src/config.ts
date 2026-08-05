export type RedirectConfig = {
  mongoUrl: string;
  databaseName: string;
  port: number;
};

const DEFAULT_PORT = 8080;

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export function loadConfig(): RedirectConfig {
  const port = process.env.PORT;

  return {
    mongoUrl: required("MONGODB_URL"),
    databaseName: required("MONGODB_DB"),
    port: port ? Number.parseInt(port, 10) : DEFAULT_PORT,
  };
}
