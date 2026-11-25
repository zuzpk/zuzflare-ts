import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function nextConfig(phase: string): NextConfig {
  return {
    reactCompiler: true,
    async rewrites() {
      return [
        { source: "/@/:method*/:action*", destination: "/api/:method*/:action*" },
        { source: "/@/:method*", destination: "/api/:method*" },
      ];
    },
    typedRoutes: false,
    distDir:
      process.env.NEXT_DIST_DIR ||
      (phase === PHASE_DEVELOPMENT_SERVER ? ".next.dev" : ".next.build"),
    cleanDistDir: true,
    poweredByHeader: false,
    images: {
      loader: "custom",
      loaderFile: "./imgloader.ts",
      remotePatterns: [
        {
          protocol: "https",
          hostname: "*",
        },
      ],
    },
    sassOptions: {
      silenceDeprecations: ["legacy-js-api"],
    },
    compiler: {
      removeConsole:
        process.env.NODE_ENV === "production" ? { exclude: ["error"] } : false,
      reactRemoveProperties: true,
    },
    experimental: {
      serverActions: {
        bodySizeLimit: "1mb",
      },
    },
    productionBrowserSourceMaps: false,
    reactStrictMode: true,
    webpack: (config) => {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        url: false,
      };
      return config;
    },
  };
}
