import "server-only";
import { db, t } from "@/db";
import { missingTable } from "./stockServer";

export type PayrollPayment = typeof t.payrollPayments.$inferSelect;
export type PayrollBooks = { periods: (typeof t.payrollPeriods.$inferSelect)[]; lines: (typeof t.payrollLines.$inferSelect)[]; payments: PayrollPayment[]; /** of payments that still count */ parts: (typeof t.expensePayments.$inferSelect)[] };

let missingAt = 0;
/** Everything recorded for payroll. Null before the tables exist; remembered for a moment, so asking inside a transaction can't break it. */
export async function loadPayrollBooks(): Promise<PayrollBooks | null> {
  if (Date.now() - missingAt < 15_000) return null;
  try {
    const [periods, lines, all, parts] = await Promise.all([db.select().from(t.payrollPeriods), db.select().from(t.payrollLines), db.select().from(t.payrollPayments), db.select().from(t.expensePayments)]);
    const payments = all.filter((p) => !p.deletedAt),
      live = new Set(payments.map((p) => p.id));
    return { periods, lines, payments, parts: parts.filter((p) => live.has(p.paymentId)) };
  } catch (e) {
    if (!missingTable(e)) throw e;
    missingAt = Date.now();
    return null;
  }
}
/** Asks again whether the tables exist: do this right before a transaction. */
export async function checkPayroll() {
  missingAt = 0;
  return (await loadPayrollBooks()) !== null;
}
/** Expense → what payroll payments repaid of it. A fully repaid one has a reimbursementId as well. */
export async function paidParts(): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const p of (await loadPayrollBooks())?.parts ?? []) out.set(p.expenseId, (out.get(p.expenseId) ?? 0) + p.amountVnd);
  return out;
}
/** What is still owed on an approved expense the employee paid. */
export const leftOn = (e: { id: string; amountVnd: number; reimbursementId: string | null }, parts: Map<string, number>) => (e.reimbursementId ? 0 : e.amountVnd - (parts.get(e.id) ?? 0));
