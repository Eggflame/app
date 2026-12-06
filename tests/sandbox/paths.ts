import path from "node:path";

export const ROOT_DIR = path.resolve(__dirname, "../..");
export const SANDBOX_DIR = path.join(ROOT_DIR, ".sandbox");
export const DEMO_FILE = path.join(SANDBOX_DIR, "demo.json");
export const PID_FILE = path.join(SANDBOX_DIR, "daemon.pid");
export const LOG_FILE = path.join(SANDBOX_DIR, "sandbox.log");
export const CLOCK_FILE = path.join(ROOT_DIR, "tests/sandbox/clock.mjs");
