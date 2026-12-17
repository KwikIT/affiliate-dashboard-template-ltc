import { defineConfig } from "tsup";

// Builds the published package into dist/: ESM (.js) and type declarations.
// The template itself compiles src/ through the "@kwikit/source" export condition and never needs dist/.
export default defineConfig({
  entry: { index: "src/index.ts", testing: "src/testing.ts" },
  format: ["esm"],
  dts: true,
  clean: true,
  sourcemap: true,
  platform: "node",
  target: "node20",
  tsconfig: "../tsconfig.build.json",
});
