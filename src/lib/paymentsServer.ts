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

export type InvoiceDetail = typeof t.invoiceDetails.$inferSelect;
let noDetailsAt = 0;
/** Currency, lines and date of the invoices, by invoice. Null before the table exists; remembered for a moment, as above. */
export async function loadInvoiceDetails(): Promise<Map<string, InvoiceDetail> | null> {
  if (Date.now() - noDetailsAt < 15_000) return null;
  try {
    return new Map((await db.select().from(t.invoiceDetails)).map((x) => [x.invoice, x]));
  } catch (e) {
    if (!missingTable(e)) throw e;
    noDetailsAt = Date.now();
    return null;
  }
}

/** Payments on one thing. Call `loadPayments` once before starting a transaction. */
export const paidOn = async (type: Payment["targetType"], id: string) => ((await loadPayments()) ?? []).filter((p) => p.targetType === type && p.targetId === id);

/** The older ledger, with payments entered on the new pages added as its own receipts and payments. */
export async function loadRecords(): Promise<Entry[]> {
  const [rows, paid, details] = await Promise.all([db.select().from(t.records), loadPayments(), loadInvoiceDetails()]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  // this ledger is in đồng: dollars received on a USD invoice count as the same share of its total in đồng
  const got = new Map<string, number>();
  const inVnd = (p: Payment, r: Entry) => {
    const d = p.currency === "USD" && details?.get(r.id);
    if (!d || !d.amount) return p.amount;
    const before = got.get(r.id) ?? 0,
      at = (n: number) => Math.round((n / d.amount) * (r.amount ?? 0));
    got.set(r.id, before + p.amount);
    return at(before + p.amount) - at(before);
  };
  const extra = (paid ?? []).flatMap((p): Entry[] => {
    const r = (p.targetType === "inv" || p.targetType === "rec") && byId.get(p.targetId ?? "");
    return r ? [{ ...r, id: p.id, kind: p.direction === "IN" ? "receipt" : "payment", sourceId: r.id, amount: inVnd(p, r), date: p.date, state: "posted", note: [p.account, p.reference, p.note].filter(Boolean).join(" · ") || null, actorId: p.createdById, createdAt: p.createdAt }] : [];
  });
  return [...rows, ...extra];
}

/** Adds what was received for each AGY call beyond the advance and two payments kept on the AGY list. */
export async function withRemitted<T extends { id: string }>(calls: T[]): Promise<(T & { remitted: number })[]> {
  const sums = new Map<string, number>();
  for (const p of (await loadPayments()) ?? []) if (p.targetType === "call" && p.targetId) sums.set(p.targetId, (sums.get(p.targetId) ?? 0) + p.amount);
  return calls.map((c) => ({ ...c, remitted: sums.get(c.id) ?? 0 }));
}

/** When each bill or Trip Account must be paid. Null before the table exists. */
export async function loadDueDates(): Promise<Map<string, string> | null> {
  try {
    return new Map((await db.select().from(t.billDueDates)).map((x) => [x.bill, x.dueDate]));
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
}
