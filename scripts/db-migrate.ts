/**
 * Creates / updates the tables in Supabase Postgres and the private Storage buckets.
 * Safe to run any time; only pending migrations are applied.
 *
 *   npm run db:migrate
 */
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { ensureBuckets } from "../src/lib/storage";

async function main() {
  const url = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set in .env");
  const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: path.join(process.cwd(), "drizzle-pg") });
  await client.end();
  console.log("✓ database tables are up to date");
  await ensureBuckets();
  console.log("✓ storage buckets: receipts, job-files (private)");
}

function explain(e: unknown) {
  // drizzle wraps the real database error in `cause`
  const err = (e as { cause?: unknown })?.cause ?? e;
  const x = err as { code?: string; message?: string; hostname?: string };
  const msg = x?.message || String(err);
  console.error("✗ " + msg + (x?.code ? `  [${x.code}]` : ""));
  if (x?.code === "ENOTFOUND" || /getaddrinfo/.test(msg))
    console.error("  → The host in DATABASE_URL can't be found. Copy the Transaction pooler string again from Supabase → Connect.");
  else if (x?.code === "28P01" || /password authentication failed/i.test(msg))
    console.error("  → Wrong database password in DATABASE_URL (the one you set when creating the project; reset it in Project Settings → Database).");
  else if (/Tenant or user not found/i.test(msg))
    console.error("  → The user name in DATABASE_URL doesn't match the pooler. It should look like postgres.<project-ref>.");
  else if (/\[YOUR-PASSWORD\]|YOUR-PROJECT-REF/.test(process.env.DATABASE_URL ?? ""))
    console.error("  → DATABASE_URL still has the placeholder text from .env.example.");
}

main().then(() => process.exit(0), (e) => { explain(e); process.exit(1); });
