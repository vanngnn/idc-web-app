import { defineConfig } from "drizzle-kit";

// Postgres (Supabase). The old SQLite migrations in ./drizzle are no longer used.
export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle-pg",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL || "" },
});
