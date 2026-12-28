import "server-only";
import { isNull } from "drizzle-orm";
import { db, t } from "@/db";
import type { Entry } from "./portfolio";
import { missingTable } from "./stockServer";

export type Payment = typeof t.payments.$inferSelect;

let missingAt = 0;
/**
 * Every payment entered under Tài chính & Kế toán. Null before the table exists in this database; that is
 * remembered for a moment, because asking again inside a transaction would break the transaction.
 */
export async function loadPayments(): Promise<Payment[] | null> {
  if (Date.now() - missingAt < 15_000) return null;
  try {
    return await db.select().from(t.payments).where(isNull(t.payments.deletedAt));
  } catch (e) {
    if (!missingTable(e)) throw e;
    missingAt = Date.now();
    return null;
  }
}
export async function loadStockCosts(): Promise<Map<string, number>> {
  if ((await loadPayments()) === null) return new Map();
  return new Map((await db.select().from(t.stockCosts)).map((x) => [x.moveId, x.extraVnd]));
}

/** Payments on one thing. Call `loadPayments` once before starting a transaction. */
export const paidOn = async (type: Payment["targetType"], id: string) => ((await loadPayments()) ?? []).filter((p) => p.targetType === type && p.targetId === id);

/** The older ledger, with payments entered on the new pages added as its own receipts and payments. */
export async function loadRecords(): Promise<Entry[]> {
  const [rows, paid] = await Promise.all([db.select().from(t.records), loadPayments()]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const extra = (paid ?? []).flatMap((p): Entry[] => {
    const r = (p.targetType === "inv" || p.targetType === "rec") && byId.get(p.targetId ?? "");
    return r ? [{ ...r, id: p.id, kind: p.direction === "IN" ? "receipt" : "payment", sourceId: r.id, amount: p.amount, date: p.date, state: "posted", note: [p.account, p.reference, p.note].filter(Boolean).join(" · ") || null, actorId: p.createdById, createdAt: p.createdAt }] : [];
  });
  return [...rows, ...extra];
}

/** Adds what was received for each AGY call beyond the advance and two payments kept on the AGY list. */
export async function withRemitted<T extends { id: string }>(calls: T[]): Promise<(T & { remitted: number })[]> {
  const sums = new Map<string, number>();
  for (const p of (await loadPayments()) ?? []) if (p.targetType === "call" && p.targetId) sums.set(p.targetId, (sums.get(p.targetId) ?? 0) + p.amount);
  return calls.map((c) => ({ ...c, remitted: sums.get(c.id) ?? 0 }));
}
