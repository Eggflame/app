import { mkdir, stat, writeFile } from "node:fs/promises";
import { ACTIVITY_FILE, SANDBOX_DIR } from "./paths";

export const touchActivity = async () => {
  await mkdir(SANDBOX_DIR, { recursive: true });
  await writeFile(ACTIVITY_FILE, "");
};

export const lastActivityAt = async () => {
  try {
    return (await stat(ACTIVITY_FILE)).mtimeMs;
  } catch {
    return 0;
  }
};
