import { defineConfig } from "tsup";

// Builds the published package into dist/: ESM (.js) and type declarations, for "." and "./drizzle".
// Dependencies and drizzle-orm (a peer) stay external. The template itself compiles src/ through the
// "@kwikit/source" export condition and never needs dist/.
export default defineConfig({
  entry: { index: "src/index.ts", drizzle: "src/drizzle/index.ts" },
  format: ["esm"],
  dts: true,
  clean: true,
  sourcemap: true,
  platform: "node",
  target: "node20",
  tsconfig: "../tsconfig.build.json",
});
