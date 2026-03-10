import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  experimental: {
    typedEnv: true,
  },
  output: "standalone",
  serverExternalPackages: ["pino"],
};

export default nextConfig;
