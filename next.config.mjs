import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: fileURLToPath(new URL(".", import.meta.url)),
  outputFileTracingIncludes: {
    "/api/workers/*/settlement": ["./public/fonts/NotoSans-*.ttf"]
  },
  experimental: {
    serverActions: { bodySizeLimit: "25mb" }
  },
  async headers() {
    return [{
      source: "/sw.js",
      headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }]
    }];
  },
  async redirects() {
    return [{ source: "/mobitel", destination: "/mobile-apk", permanent: false }];
  }
};

export default nextConfig;
