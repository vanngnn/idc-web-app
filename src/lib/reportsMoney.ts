import "server-only";
import { desc } from "drizzle-orm";
import { db, t } from "@/db";
import { missingTable } from "./stockServer";

/** Postgres "undefined_column": the table is there, but an earlier version of it. */
const olderTable = (e: unknown) => [e, (e as { cause?: unknown })?.cause].some((x) => (x as { code?: string })?.code === "42703");

export type MoneyReport = typeof t.moneyReports.$inferSelect;
let missingAt = 0;
/** Transfers people reported, newest first. Null before the table exists; remembered for a moment, so asking inside a transaction can't break it. */
export async function loadReports(): Promise<MoneyReport[] | null> {
  if (Date.now() - missingAt < 15_000) return null;
  try {
    return await db.select().from(t.moneyReports).orderBy(desc(t.moneyReports.createdAt));
  } catch (e) {
    if (!missingTable(e) && !olderTable(e)) throw e;
    missingAt = Date.now();
    return null;
  }
}
