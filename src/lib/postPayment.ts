import "server-only";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { ADVANCE, FREE, cash, tidy, type Account, type Cur, type Side } from "./accounts";
import { loadPayables, loadReceivables } from "./accountsServer";
import type { CurrentUser } from "./auth";
import { loadBooks } from "./books";
import type { Payment } from "./paymentsServer";
import { syncSupplierPaid } from "./supplierPaid";
import { loadVendors } from "./vendorServer";

/** Says why something can't be saved; the transaction it is thrown in is undone. */
export class Refused extends Error {}
export type Part = { key: string; amount: number };
const isAdvance = (key: string) => key === ADVANCE || key.startsWith(ADVANCE + ":");
export type PayDetails = Pick<Payment, "date" | "method" | "account" | "reference" | "note">;

/**
 * Records what a client paid or a vendor was paid, spread over the debts it settles. The key FREE takes what isn't
 * for any Ref yet; what that is above everything owed becomes an advance. ADVANCE is an advance from the start.
 * Call `checkBooks` before, then this inside a transaction.
 */
export async function post(u: CurrentUser, l: (vi: string, en: string) => string, vi: boolean, x: { side: Side; accountId: string; currency: Cur; d: PayDetails; rows: Part[]; batch: string }) {
  const { side, accountId, currency, d, rows, batch } = x;
  if (!Array.isArray(rows) || rows.length > 300) throw new Refused(l("Dữ liệu không hợp lệ", "Invalid data"));
  const { accounts } = side === "IN" ? await loadReceivables(u, vi) : await loadPayables(u, vi);
  let a: Pick<Account, "id" | "name" | "charges" | "left"> | undefined = accounts.find((x) => x.id === accountId && x.currency === currency);
  // a client who owes nothing yet can still pay in advance
  if (!a && side === "IN" && (currency === "USD" || currency === "VND")) {
    const c = await first(db.select().from(t.customers).where(eq(t.customers.id, String(accountId))));
    if (c && c.id !== "pending-client") a = { id: c.id, name: c.name, charges: [], left: 0 };
  }
  if (!a && side === "OUT" && currency === "VND") {
    const v = (await loadVendors())?.find((x) => x.id === accountId);
    if (v) a = { id: v.id, name: v.name, charges: [], left: 0 };
  }
  if (!a) throw new Refused(l("Không tìm thấy công nợ này. Tải lại trang.", "This account wasn't found. Reload the page."));
  const used = rows.filter((r) => Number(r.amount));
  if (!used.length) throw new Refused(l("Nhập số tiền", "Enter an amount"));
  if (new Set(used.map((r) => r.key)).size !== used.length) throw new Refused(l("Dữ liệu không hợp lệ", "Invalid data"));
  if (!(used.reduce((n, r) => n + Number(r.amount), 0) > 0)) throw new Refused(l("Tổng thanh toán phải lớn hơn 0", "The total must be more than 0"));
  const done: string[] = [],
    books = await loadBooks(),
    onRefs = used.filter((r) => r.key !== FREE && !isAdvance(r.key)).reduce((n, r) => n + Number(r.amount), 0),
    room = Math.max(0, tidy(a.left - onRefs, currency)); // what can still be paid off without choosing a Ref
  const loose = async (amount: number, jobId?: string) => {
    const [row] = await db.insert(t.payments).values({ ...d, batch, direction: side, amount, currency, targetType: side === "IN" ? "cus" : "ven", targetId: a.id, party: a.name, createdById: u.id }).returning({ id: t.payments.id });
    if (jobId !== undefined) await db.insert(t.paymentAdvances).values({ paymentId: row.id, jobId: jobId || null });
    done.push(`${jobId === undefined ? l("Chưa phân bổ", "Not allocated") : l("Trả trước", "In advance")}: ${cash(amount, currency)}`);
  };
  for (const r of used) {
    const amount = tidy(Number(r.amount), currency);
    if (r.key === FREE || isAdvance(r.key)) {
      if (!(amount > 0) || amount > 1e12) throw new Refused(l("Số tiền không hợp lệ", "Invalid amount"));
      if (!books) await loose(amount);
      else if (r.key === FREE) {
        const debt = Math.min(room, amount),
          more = tidy(amount - debt, currency);
        if (debt > 0) await loose(debt);
        if (more > 0) await loose(more, "");
      } else {
        const jobId = r.key.slice(ADVANCE.length + 1);
        if (jobId && !(await first(db.select({ id: t.jobs.id }).from(t.jobs).where(eq(t.jobs.id, jobId))))) throw new Refused(l("Ref không hợp lệ", "Invalid Ref"));
        await loose(amount, jobId);
      }
      continue;
    }
    const c = a.charges.find((x) => x.key === r.key);
    if (!c) throw new Refused(l("Một khoản nợ không còn nữa. Tải lại trang.", "One of the debts no longer exists. Reload the page."));
    const credit = c.left < 0 && !!c.entry;
    if (credit ? !(amount < 0 && amount >= c.left) : !(amount > 0) || amount > 1e12) throw new Refused(l("Số tiền không hợp lệ", "Invalid amount"));
    // without a Trip Account yet, what comes in is an advance and has no limit
    if (!credit && !c.noTa && amount > c.left) throw new Refused(l(`${c.ref} chỉ còn ${cash(Math.max(0, c.left), currency)}. Tải lại trang nếu vừa có người ghi nhận.`, `Only ${cash(Math.max(0, c.left), currency, false)} is left on ${c.ref}. Reload the page if someone has just recorded a payment.`));
    const [type, id] = [c.key.slice(0, c.key.indexOf(":")), c.key.slice(c.key.indexOf(":") + 1)];
    await db.insert(t.payments).values({ ...d, batch, direction: side, amount, currency, targetType: type as Payment["targetType"], targetId: id, party: a.name, createdById: u.id });
    if (type === "exp") await syncSupplierPaid(id);
    done.push(`${c.ref} ${c.title}: ${cash(amount, currency)}`);
  }
  return { party: a.name, text: done.join("; ") };
}
