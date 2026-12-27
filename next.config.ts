import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep production builds from replacing live development chunks.
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  serverExternalPackages: ["better-sqlite3"],
  outputFileTracingIncludes: { "/**": ["./assets/**"] }, // fonts and letterhead of the Trip Account
  experimental: {
    serverActions: { bodySizeLimit: "25mb" }, // Trip Account PDF uploads
  },
};

export default nextConfig;
