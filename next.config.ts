import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/nereus", destination: "/nereus/index.html" }];
  },
};

export default nextConfig;
