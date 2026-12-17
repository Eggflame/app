import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  constants,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { sourceFingerprint } from "../sandbox/fingerprint";
import { inCI } from "./ci";
import { sandboxEnv } from "./sandbox";

const FORMAT = 1;

export const BUILD_ORIGIN = "http://build-origin.invalid";

const PLACEHOLDER_URL = "http://placeholder.invalid";

export const buildEnv = (distDir: string): Record<string, string> => ({
  ...sandboxEnv,
  PORT: "3000",
  DATABASE_URL: "mongodb://placeholder.invalid/eggflame?replicaSet=rs0",
  BETTER_AUTH_URL: BUILD_ORIGIN,
  NEXT_PUBLIC_APP_URL: BUILD_ORIGIN,
  STRIPE_API_BASE_URL: PLACEHOLDER_URL,
  SHORT_LINK_BASE_URL: PLACEHOLDER_URL,
  SANDBOX_DEV_ORIGIN: "",
  NEXT_DIST_DIR: distDir,
  NEXT_TELEMETRY_DISABLED: "1",
  BUILD_CPUS: "2",
});

const NOT_STORED = new Set([
  "BUILD_KEY",
  "cache",
  "diagnostics",
  "standalone",
  "trace",
  "trace-build",
  "types",
]);

const REWRITABLE = new Set([".js", ".cjs", ".mjs", ".json", ".map"]);

const ENV_FILES = [
  ".env",
  ".env.local",
  ".env.production",
  ".env.production.local",
];

const AMBIENT = /^(NEXT_|NODE_ENV$|TURBOPACK)/;

const hashTree = (root: string, dir: string, hash = createHash("sha256")) => {
  if (!existsSync(dir)) return hash.update("none");
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const full = path.join(dir, entry.name);
    hash.update(path.relative(root, full));
    if (entry.isDirectory()) hashTree(root, full, hash);
    else if (entry.isFile()) {
      hash.update(readFileSync(full, "utf8").replaceAll(root, "<root>"));
    }
  }
  return hash;
};

const readIfExists = (file: string) =>
  existsSync(file) ? readFileSync(file, "utf8") : null;

export const buildKey = ({
  root,
  distDir,
  source = sourceFingerprint(root),
  env = process.env,
}: {
  root: string;
  distDir: string;
  source?: string;
  env?: Record<string, string | undefined>;
}) => {
  const canonical = buildEnv(distDir);
  const ambient = Object.keys(env)
    .filter((name) => AMBIENT.test(name) && !(name in canonical))
    .sort()
    .map((name) => [name, env[name]]);
  const inputs = {
    format: FORMAT,
    source,
    distDir,
    env: canonical,
    ambient,
    envFiles: ENV_FILES.map((name) => readIfExists(path.join(root, name))),
    prismaClient: hashTree(root, path.join(root, "generated/prisma")).digest(
      "hex",
    ),
    installed: readIfExists(path.join(root, "node_modules/.pnpm/lock.yaml")),
    node: [process.version, process.platform, process.arch],
  };
  return createHash("sha256").update(JSON.stringify(inputs)).digest("hex");
};

type Meta = { root: string; rewrite: string[]; bytes: number; count: number };

const walk = (dir: string, base = dir): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (dir === base && NOT_STORED.has(entry.name)) return [];
    if (entry.isDirectory()) return walk(full, base);
    return [path.relative(base, full)];
  });

const scan = (dist: string, root: string) => {
  const rewrite: string[] = [];
  let bytes = 0;
  const files = walk(dist);
  for (const file of files) {
    const full = path.join(dist, file);
    const stat = lstatSync(full);
    bytes += stat.size;
    if (!stat.isFile()) continue;
    const content = readFileSync(full);
    if (content.includes(root) || content.includes(BUILD_ORIGIN)) {
      rewrite.push(file);
    }
  }
  return { rewrite, bytes, count: files.length };
};

const localize = (
  dist: string,
  files: string[],
  from: string,
  to: { root: string; origin: string },
) => {
  for (const file of files) {
    const full = path.join(dist, file);
    const content = readFileSync(full, "utf8");
    writeFileSync(
      full,
      content.replaceAll(from, to.root).replaceAll(BUILD_ORIGIN, to.origin),
    );
  }
};

const copyTree = (from: string, to: string) =>
  cpSync(from, to, {
    recursive: true,
    verbatimSymlinks: true,
    mode: constants.COPYFILE_FICLONE,
    filter: (source) =>
      path.dirname(source) !== from || !NOT_STORED.has(path.basename(source)),
  });

const clearDist = (dist: string) => {
  mkdirSync(dist, { recursive: true });
  for (const name of readdirSync(dist)) {
    if (name !== "cache")
      rmSync(path.join(dist, name), { recursive: true, force: true });
  }
};

const entryMeta = (entry: string): Meta | undefined => {
  try {
    return JSON.parse(readFileSync(path.join(entry, "meta.json"), "utf8"));
  } catch {
    return undefined;
  }
};

const publish = (store: string, key: string, dist: string, meta: Meta) => {
  mkdirSync(store, { recursive: true });
  const draft = path.join(
    store,
    `.draft-${process.pid}-${randomBytes(4).toString("hex")}`,
  );
  try {
    copyTree(dist, path.join(draft, "files"));
    writeFileSync(path.join(draft, "meta.json"), JSON.stringify(meta));
    renameSync(draft, path.join(store, key));
  } finally {
    rmSync(draft, { recursive: true, force: true });
  }
};

const restore = (
  entry: string,
  meta: Meta,
  dist: string,
  target: { root: string; origin: string },
) => {
  const now = new Date();
  utimesSync(path.join(entry, "meta.json"), now, now);
  clearDist(dist);
  copyTree(path.join(entry, "files"), dist);
  const count = walk(dist).length;
  if (count !== meta.count) {
    throw new Error(`the stored build has ${count} of ${meta.count} files`);
  }
  localize(dist, meta.rewrite, meta.root, target);
};

const discard = (entry: string) => {
  const trash = path.join(
    path.dirname(entry),
    `.trash-${process.pid}-${randomBytes(4).toString("hex")}`,
  );
  try {
    renameSync(entry, trash);
  } catch {
    return;
  }
  rmSync(trash, { recursive: true, force: true });
};

const DRAFT_TTL_MS = 60 * 60_000;

export const prune = (store: string, maxBytes: number) => {
  if (!existsSync(store)) return;
  const entries = readdirSync(store).flatMap((name) => {
    const entry = path.join(store, name);
    if (name.startsWith(".draft-") || name.startsWith(".trash-")) {
      const abandoned =
        name.startsWith(".trash-") ||
        Date.now() - statSync(entry).mtimeMs > DRAFT_TTL_MS;
      if (abandoned) {
        rmSync(entry, { recursive: true, force: true });
      }
      return [];
    }
    const meta = entryMeta(entry);
    if (!meta) {
      discard(entry);
      return [];
    }
    const usedAt = statSync(path.join(entry, "meta.json")).mtimeMs;
    return [{ entry, bytes: meta.bytes, usedAt }];
  });
  entries.sort((a, b) => b.usedAt - a.usedAt);
  let total = 0;
  for (const [index, { entry, bytes }] of entries.entries()) {
    total += bytes;
    if (index > 0 && total > maxBytes) discard(entry);
  }
};

const nextBuild = (root: string, env: Record<string, string>) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn(path.join(root, "node_modules/.bin/next"), ["build"], {
      cwd: root,
      env: { ...process.env, ...env },
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`next build exited with ${code}`)),
    );
  });

export const DEFAULT_STORE = inCI()
  ? null
  : (process.env.BUILD_CACHE_DIR ??
    path.join(homedir(), ".cache/eggflame-builds"));

const maxBytesFromEnv = () => {
  const megabytes = Number(process.env.BUILD_CACHE_MAX_MB ?? 3000);
  if (!(megabytes > 0)) {
    throw new Error(
      `BUILD_CACHE_MAX_MB must be a positive number of megabytes, got ${process.env.BUILD_CACHE_MAX_MB}`,
    );
  }
  return megabytes * 1024 * 1024;
};

export type EnsureBuildOptions = {
  root: string;
  distDir: string;
  origin: string;
  source?: string;
  store?: string | null;
  maxBytes?: number;
  build?: (env: Record<string, string>) => Promise<void>;
  log?: (message: string) => void;
};

export const ensureBuild = async ({
  root,
  distDir,
  origin,
  source,
  store = DEFAULT_STORE,
  maxBytes = maxBytesFromEnv(),
  build = (env) => nextBuild(root, env),
  log = (message) => console.log(`[build] ${message}`),
}: EnsureBuildOptions): Promise<"fresh" | "restored" | "built"> => {
  const key = buildKey({ root, distDir, source });
  const dist = path.join(root, distDir);
  const stampFile = path.join(dist, "BUILD_KEY");
  const stamp = JSON.stringify({ key, origin });
  if (
    readIfExists(stampFile) === stamp &&
    existsSync(path.join(dist, "BUILD_ID"))
  ) {
    return "fresh";
  }
  const startedAt = Date.now();
  const seconds = () => Math.round((Date.now() - startedAt) / 100) / 10;

  const entry = store && path.join(store, key);
  const meta = entry && entryMeta(entry);
  if (entry && meta) {
    try {
      restore(entry, meta, dist, { root, origin });
      writeFileSync(stampFile, stamp);
      log(`reused build ${key.slice(0, 12)} from ${store} in ${seconds()} s`);
      return "restored";
    } catch (error) {
      log(`could not reuse build ${key.slice(0, 12)}, building: ${error}`);
      discard(entry);
    }
  }

  clearDist(dist);
  log(`building the app into ${distDir}`);
  await build(buildEnv(distDir));
  const built = { root, ...scan(dist, root) };
  const unsafe = built.rewrite.filter(
    (file) => !REWRITABLE.has(path.extname(file)),
  );
  if (unsafe.length > 0) {
    log(
      `not storing the build: ${unsafe.join(", ")} hold the build origin or path, and only ${[...REWRITABLE].join(" ")} files can be rewritten. Building again for this worktree only.`,
    );
    await build({
      ...buildEnv(distDir),
      NEXT_PUBLIC_APP_URL: origin,
      BETTER_AUTH_URL: origin,
    });
  } else {
    if (buildKey({ root, distDir }) !== key) {
      log("not storing the build: the source changed while it built");
    } else if (store) {
      try {
        publish(store, key, dist, built);
        prune(store, maxBytes);
      } catch (error) {
        log(`could not store build ${key.slice(0, 12)}: ${error}`);
      }
    }
    localize(dist, built.rewrite, root, { root, origin });
  }
  writeFileSync(stampFile, stamp);
  log(`built in ${seconds()} s`);
  return "built";
};
