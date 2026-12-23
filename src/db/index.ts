import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";

const dbFile =
  process.env.DATABASE_FILE || path.join(process.cwd(), "data", "idc.db");

function open() {
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const sqlite = new Database(dbFile);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}

const g = globalThis as unknown as { __idcDb?: ReturnType<typeof open> };
export const db = g.__idcDb ?? (g.__idcDb = open());
// Apply any pending migrations so a fresh checkout "just works". Runs on every
// module load (cheap when nothing is pending) so `npm run dev` picks up new
// migrations after a hot reload without a restart.
migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
export * as t from "./schema";
