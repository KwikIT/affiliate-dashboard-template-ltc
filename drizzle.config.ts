// Migrations for the app's database. Add each package's or app module's schema file here.
//   npm run db:generate   (after changing a schema: writes a migration to ./drizzle)
//   npm run db:migrate    (applies pending migrations to DATABASE_URL)

import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: ["./packages/shopify-orders-intake/src/drizzle/schema.ts", "./packages/sync-core/src/drizzle/schema.ts", "./src/server/sync/schema.ts"],
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
