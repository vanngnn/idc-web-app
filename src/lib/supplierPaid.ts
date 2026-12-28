import "server-only";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { paidOn } from "./paymentsServer";

/** Keeps "Đã trả NCC" on an expense in step with the payments recorded for it. */
export async function syncSupplierPaid(expenseId: string) {
  const e = await first(db.select().from(t.expenses).where(eq(t.expenses.id, expenseId)));
  if (!e) return;
  const paid = await paidOn("exp", expenseId);
  const full = paid.reduce((n, p) => n + p.amount, 0) >= e.amountVnd && paid.length > 0;
  // noon, so the day is the same whatever time zone the server is in
  await db.update(t.expenses).set({ supplierPaidAt: full ? new Date(paid.map((p) => p.date).sort().at(-1)! + "T05:00:00Z") : null }).where(eq(t.expenses.id, expenseId));
}
