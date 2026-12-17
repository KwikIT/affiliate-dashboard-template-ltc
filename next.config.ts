import type { NextConfig } from "next";

// Next.js config for the affiliate dashboard template.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The shared packages are compiled from their TypeScript source, like app code.
  transpilePackages: ["@kwikit/bff-core", "@kwikit/bydesign-client", "@kwikit/oidc-session", "@kwikit/obo", "@kwikit/ebo", "@kwikit/rep-scope", "@kwikit/netfi-wallet", "@kwikit/wallet", "@kwikit/netfi-subscriptions", "@kwikit/shopify-admin-client", "@kwikit/shopify-orders-intake", "@kwikit/shared-state", "@kwikit/sync-core"],
  typescript: { ignoreBuildErrors: false },
  eslint: { ignoreDuringBuilds: true },
  webpack(config) {
    // Packages that are also published (bff-core, shopify-admin-client) export a dist/ build. Inside this
    // repo they resolve to src/ instead (the "@kwikit/source" export condition), so no build step is needed.
    config.resolve.conditionNames = ["@kwikit/source", ...(config.resolve.conditionNames ?? ["..."])];
    return config;
  },
};

export default nextConfig;
