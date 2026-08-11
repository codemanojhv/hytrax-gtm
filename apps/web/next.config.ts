import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The initial slice uses no next/image components. Keep the local build
  // independent of native Sharp; Cloudflare Images will be added before
  // image optimization is enabled in production.
  images: { unoptimized: true },
};

export default nextConfig;
