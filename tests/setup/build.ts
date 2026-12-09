import path from "node:path";
import { ensureBuild } from "./build-cache";
import { BASE_URL } from "./sandbox";

ensureBuild({
  root: path.resolve(__dirname, "../.."),
  distDir: ".next",
  origin: BASE_URL,
}).then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
