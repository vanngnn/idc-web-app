import "server-only";
import { db, t } from "@/db";
import { canByCode, canViewDept, type CurrentUser } from "./auth";
import { desc } from "drizzle-orm";
export const financeAccess = (u: CurrentUser) =>
  ["ADMIN", "MANAGER", "ACCOUNTANT"].includes(u.role) &&
  canByCode(u, "ACCOUNTING", "VIEW");
export const approver = (u: CurrentUser) =>
  ["ADMIN", "MANAGER"].includes(u.role);
export async function portfolio(u: CurrentUser) {
  return (await db
      .select()
      .from(t.jobs)
      .orderBy(desc(t.jobs.createdAt), desc(t.jobs.code)))
    .filter((j) => canViewDept(u, j.departmentId));
}
export type Job = Awaited<ReturnType<typeof portfolio>>[number];
export type Entry = typeof t.records.$inferSelect;
export function totals(rows: Entry[]) {
  const sum = (kind: string, state: string) =>
    rows
      .filter((r) => r.kind === kind && r.state === state)
      .reduce((n, r) => n + (r.amount || 0), 0);
  const revenue = sum("invoice", "issued"),
    cost = sum("expense", "approved"),
    received = sum("receipt", "posted"),
    paid = sum("payment", "posted");
  return {
    revenue,
    cost,
    profit: revenue - cost,
    receivable: revenue - received,
    payable: cost - paid,
    cash: received - paid,
  };
}
export const balance = (r: Entry, rows: Entry[]) =>
  (r.amount || 0) -
  rows
    .filter((x) => x.sourceId === r.id && x.state === "posted")
    .reduce((n, x) => n + (x.amount || 0), 0);
export const money = (n: number) => n.toLocaleString("vi-VN") + " ₫";
