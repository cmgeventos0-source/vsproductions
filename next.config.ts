import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  eslint: {
    ignoreDuringBuilds: false,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "picsum.photos" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "ufkzlmyxqwefdcvhdcli.supabase.co" },
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '5mb',
      allowedOrigins: [
        'localhost:3001',
        'localhost:3000',
        '*.trycloudflare.com',
        '*.loca.lt',
        '*.ngrok-free.app',
      ],
    },
  },
};

export default nextConfig;
