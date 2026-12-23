import { AsyncLocalStorage } from "node:async_hooks";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

/**
 * Supabase Postgres. DATABASE_URL is the pooled connection string from
 * Supabase → Project Settings → Database → Connection string ("Transaction pooler",
 * port 6543). Migrations are applied with `npm run db:migrate`.
 */
function open() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env and paste your Supabase connection string.",
    );
  }
  const client = postgres(url, {
    // the Supabase transaction pooler does not support prepared statements
    prepare: false,
    max: Number(process.env.DATABASE_POOL_SIZE || 5),
  });
  return drizzle(client, { schema });
}

type Db = ReturnType<typeof open>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
const g = globalThis as unknown as { __idcDb?: Db; __idcTx?: AsyncLocalStorage<Tx> };
const current = (g.__idcTx ??= new AsyncLocalStorage<Tx>());

/**
 * Inside `db.transaction(...)`, every use of `db` (including in helpers such as the
 * reference-number generator) runs on that transaction, so they see its own inserts.
 * Writers are serialized with an advisory lock, like SQLite's "immediate" transactions,
 * so two people can never be given the same AGY / EXP / RMB number.
 */
async function transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const active = current.getStore();
  if (active) return fn(active);
  const real = (g.__idcDb ??= open());
  return real.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(727274)`);
    return current.run(tx, () => fn(tx));
  });
}

// Opened on first use, so `next build` works without a database connection.
export const db = new Proxy({} as Db, {
  get(_target, prop) {
    if (prop === "transaction") return transaction;
    const real = current.getStore() ?? (g.__idcDb ??= open());
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
}) as Omit<Db, "transaction"> & { transaction: typeof transaction };

/** First row of a query, or undefined. Replaces SQLite's synchronous `.get()`. */
export async function first<T>(q: PromiseLike<T[]>): Promise<T | undefined> {
  const rows = await q;
  return rows[0];
}

/** The row an INSERT … RETURNING just wrote (always present). */
export async function one<T>(q: PromiseLike<T[]>): Promise<T> {
  const rows = await q;
  if (!rows[0]) throw new Error("Expected a row but the query returned none");
  return rows[0];
}

export * as t from "./schema";
