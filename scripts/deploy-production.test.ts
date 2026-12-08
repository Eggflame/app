import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const script = join(import.meta.dirname, "deploy-production.sh");

let repo: string;
let bin: string;
let calls: string;

const git = (...args: string[]) =>
  spawnSync("git", args, { cwd: repo, encoding: "utf8" }).stdout.trim();

const stub = (name: string, body: string) => {
  const path = join(bin, name);
  writeFileSync(
    path,
    `#!/usr/bin/env bash\necho "${name} $*" >> "$CALLS"\n${body}\n`,
  );
  chmodSync(path, 0o755);
};

const deploy = (args: string[], answer = "") =>
  spawnSync("bash", [script, ...args], {
    cwd: repo,
    input: `${answer}\n`,
    encoding: "utf8",
    env: {
      ...process.env,
      CALLS: calls,
      PATH: `${bin}:${process.env.PATH}`,
    },
  });

const recorded = () => readFileSync(calls, "utf8");

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "deploy-repo-"));
  bin = mkdtempSync(join(tmpdir(), "deploy-bin-"));
  calls = join(bin, "calls.log");
  stub(
    "gcloud",
    `[[ "$1 $2 $3" == "run services describe" ]] && echo production-00042-abc; exit 0`,
  );
  stub(
    "docker",
    `for last; do :; done; echo "context marker: $(cat "$last/marker.txt" 2>/dev/null)" >> "$CALLS"`,
  );

  git("init", "--quiet", "--initial-branch=main");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  writeFileSync(join(repo, "marker.txt"), "main");
  git("add", ".");
  git("commit", "--quiet", "-m", "main");
  git("switch", "--quiet", "-c", "hotfix");
  writeFileSync(join(repo, "marker.txt"), "hotfix");
  git("commit", "--quiet", "-am", "hotfix");
  git("tag", "v1.0.1");
  git("switch", "--quiet", "main");
  writeFileSync(join(repo, "marker.txt"), "dirty");
});

beforeEach(() => {
  writeFileSync(calls, "");
});

afterAll(() => {
  rmSync(repo, { recursive: true, force: true });
  rmSync(bin, { recursive: true, force: true });
});

describe("deploy-production.sh", () => {
  it("refuses a branch name before it builds or deploys", () => {
    const result = deploy(["app", "hotfix"], "hotfix");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("hotfix is not a tag");
    expect(recorded()).toBe("");
  });

  it("refuses an unknown service", () => {
    const result = deploy(["web", "v1.0.1"], "v1.0.1");

    expect(result.status).toBe(2);
    expect(recorded()).toBe("");
  });

  it("deploys nothing without the typed tag as confirmation", () => {
    const result = deploy(["app", "v1.0.1"], "y");

    expect(result.status).toBe(1);
    expect(recorded()).not.toMatch(/docker|gcloud run deploy/);
  });

  it("builds a hotfix tag from a clean checkout and deploys it to the production project", () => {
    const commit = git("rev-parse", "v1.0.1");
    const image = `europe-west1-docker.pkg.dev/eggflame/app/production:${commit}`;

    const result = deploy(["app", "v1.0.1"], "v1.0.1");

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`Commit:           ${commit}`);
    expect(result.stdout).toContain(`Image:            ${image}`);
    expect(result.stdout).toContain("Current revision: production-00042-abc");
    expect(result.stdout).toContain(
      "gcloud run services update-traffic production --to-revisions production-00042-abc=100 --project eggflame --region europe-west1",
    );
    const log = recorded();
    expect(log).toContain("--platform linux/amd64");
    expect(log).toContain("context marker: hotfix");
    expect(log).toContain(
      `gcloud run deploy production --image ${image} --project eggflame --region europe-west1`,
    );
    expect(log).toContain(
      "gcloud run services update-traffic production --to-latest --project eggflame --region europe-west1",
    );
    expect(log).not.toMatch(/--set-env-vars|--update-env-vars|--set-secrets/);
  });

  it("builds the app's standalone output in a linux/amd64 Node container before it packs the image", () => {
    writeFileSync(
      join(repo, "Dockerfile"),
      "ARG NODE_IMAGE=node:26-trixie-slim@sha256:abc\n",
    );
    writeFileSync(
      join(repo, "package.json"),
      '{ "packageManager": "pnpm@10.33.4" }\n',
    );
    mkdirSync(join(repo, "scripts"));
    writeFileSync(join(repo, "scripts", "build-standalone.sh"), "");
    chmodSync(join(repo, "scripts", "build-standalone.sh"), 0o755);
    git("switch", "--quiet", "hotfix");
    git("add", ".");
    git("commit", "--quiet", "-m", "standalone");
    git("tag", "v1.0.2");

    const result = deploy(["app", "v1.0.2"], "v1.0.2");

    expect(result.status).toBe(0);
    const log = recorded();
    const run = log.indexOf("docker run --rm --platform linux/amd64");
    expect(run).toBeGreaterThan(-1);
    expect(run).toBeLessThan(log.indexOf("docker buildx build"));
    expect(log).toMatch(
      /node:26-trixie-slim@sha256:abc npm exec --yes --package=pnpm@10\.33\.4 -- scripts\/build-standalone\.sh/,
    );
  });

  it("builds an app tag without the standalone script from its Dockerfile alone", () => {
    deploy(["app", "v1.0.1"], "v1.0.1");

    expect(recorded()).not.toContain("docker run");
  });

  it("builds the redirect service from its own folder", () => {
    const commit = git("rev-parse", "v1.0.1");

    deploy(["redirect", "v1.0.1"], "v1.0.1");

    expect(recorded()).toMatch(/docker buildx build .*\/services\/redirect\n/);
    expect(recorded()).toContain(
      `gcloud run deploy redirect --image europe-west1-docker.pkg.dev/eggflame/app/redirect:${commit} --project eggflame --region europe-west1`,
    );
  });
});
