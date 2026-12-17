import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Workspace packages resolve to their TypeScript source (the "@kwikit/source" export condition), never
  // to dist/. The rest is Vite's default server conditions.
  ssr: { resolve: { conditions: ["@kwikit/source", "module", "node", "development|production"] } },
  test: { environment: "node", include: ["src/**/*.test.ts", "packages/*/src/**/*.test.ts"], env: { LOG_LEVEL: "error" } },
});
