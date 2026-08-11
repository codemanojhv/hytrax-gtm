import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The initial slice uses no next/image components. Keep the local build
  // independent of native Sharp; Cloudflare Images will be added before
  // image optimization is enabled in production.
  images: { unoptimized: true },
  ...(process.env.NEXT_STATIC_EXPORT === "1"
    ? { output: "export", trailingSlash: true }
    : {}),
};

export default nextConfig;
