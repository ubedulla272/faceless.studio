import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["localhost", "127.0.0.1", "*.genspark.ai", "*.gsk.ai"],
  serverExternalPackages: ["@prisma/client", "bcryptjs", "prisma"],
  experimental: {
    serverActions: { bodySizeLimit: "25mb" },
  },
};

export default nextConfig;
