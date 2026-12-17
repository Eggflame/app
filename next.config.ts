import type { NextConfig } from "next";

const securityHeaders = [
  // One year, this host only: the short link domain and any other subdomain
  // decide their own. Browsers ignore HSTS over plain http, so local dev and
  // the sandbox are unaffected.
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  experimental: {
    typedEnv: true,
    ...(process.env.BUILD_CPUS ? { cpus: Number(process.env.BUILD_CPUS) } : {}),
  },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  output: "standalone",
  poweredByHeader: false,
  allowedDevOrigins: process.env.SANDBOX_DEV_ORIGIN
    ? [process.env.SANDBOX_DEV_ORIGIN]
    : [],
  typescript: {
    ignoreBuildErrors: process.env.SKIP_BUILD_TYPECHECK === "true",
  },
  serverExternalPackages: ["pino"],
  turbopack: {
    rules: {
      "*.svg": {
        loaders: ["@svgr/webpack"],
        as: "*.js",
      },
    },
  },
  images: {
    remotePatterns: [],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
