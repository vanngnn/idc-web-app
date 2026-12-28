import "server-only";
import { db, t } from "@/db";
import { loadPayables, loadReceivables } from "./accountsServer";
import type { CurrentUser } from "./auth";
import { listExpenses } from "./expenseQueries";
import { loadPayments } from "./paymentsServer";

/** One movement of company money, already made. */
export type Move = {
  key: string;
  /** YYYY-MM-DD, "" when nobody entered it */
  date: string;
  in: boolean;
  kind: string;
  what: string;
  ref: string;
  href?: string;
  /** bank account or cash */
  account: string;
  detail: string;
  amount: number;
  currency: string;
  /** a payment that belongs to no client or supplier, so it is removed on this page */
  removable?: boolean;
};

/**
 * Every payment in and out, from wherever it was recorded. Expenses a colleague paid themselves or from
 * an advance are not listed: the company's money moved with the reimbursement or the advance.
 */
export async function loadMoves(u: CurrentUser, vi: boolean): Promise<{ moves: Move[]; ready: boolean }> {
  const l = (a: string, b: string) => (vi ? a : b);
  const [owed, owing, expenses, payments, repaid, advances, users] = await Promise.all([loadReceivables(u, vi), loadPayables(u, vi), listExpenses(u), loadPayments(), db.select().from(t.reimbursements), db.select().from(t.advances), db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)]);
  const person = new Map(users.map((x) => [x.id, x.n]));
  const cashName = l("Tiền mặt", "Cash"),
    bank = l("Chuyển khoản", "Bank transfer");
  const out: Move[] = [];
  const add = (m: Omit<Move, "currency" | "account" | "detail"> & Partial<Move>) => m.amount > 0 && out.push({ currency: "VND", account: "", detail: "", ...m });
  const seen = new Set<string>();

  for (const [list, received] of [[owed, true], [owing, false]] as const)
    for (const a of list.accounts)
      for (const p of a.paid) {
        seen.add(p.id);
        const c = a.charges.find((x) => x.key === p.charge)!;
        add({
          key: p.id, date: p.date, in: received, currency: a.currency, amount: p.amount, ref: p.ref,
          kind: received ? l("Khách hàng trả", "Client payment") : l("Trả nhà cung cấp", "Supplier payment"),
          what: received ? `Remittance · ${a.short || a.name}` : `${l("Thanh toán", "Payment to")} ${a.short || a.name}`,
          href: received ? c.href : "/payable/bill/" + encodeURIComponent(c.key),
          account: p.account || p.method,
          detail: [p.what, p.reference, p.note].filter(Boolean).join(" · "),
        });
      }
  for (const p of payments ?? []) {
    // a payment on something this user can't see isn't shown as an unexplained one
    if (seen.has(p.id) || p.targetType) continue;
    add({ key: p.id, date: p.date, in: p.direction === "IN", currency: p.currency, amount: p.amount, ref: "", kind: p.direction === "IN" ? l("Thu khác", "Other income") : l("Chi khác", "Other payment"), what: p.party, account: p.account || (p.method === "CASH" ? cashName : bank), detail: [p.reference, p.note].filter(Boolean).join(" · "), removable: true });
  }
  for (const e of expenses)
    if (e.status === "APPROVED" && e.paidBy === "COMPANY") add({ key: e.id, date: e.expenseDate, in: false, kind: l("Công ty chi trực tiếp", "Paid by the company"), what: [e.title, e.merchant].filter(Boolean).join(" · "), ref: e.ref, href: "/expenses/" + e.id, amount: e.amountVnd });
  for (const r of repaid) add({ key: r.id, date: r.paidOn, in: false, kind: l("Hoàn ứng nhân viên", "Staff reimbursement"), what: `${l("Hoàn ứng", "Reimbursement")} · ${person.get(r.employeeId) ?? "—"}`, ref: r.ref, account: r.method === "CASH" ? cashName : bank, detail: [r.reference, r.note].filter(Boolean).join(" · "), amount: r.amountVnd });
  for (const a of advances) {
    const base = { ref: a.ref, href: "/advances/" + a.id, detail: a.purpose },
      name = person.get(a.employeeId) ?? "—";
    if (a.status === "ISSUED" || a.status === "SETTLED") add({ ...base, key: a.id + "o", date: a.issuedOn ?? "", in: false, kind: l("Tạm ứng nhân viên", "Staff advance"), what: `${l("Chi tạm ứng", "Advance")} · ${name}`, account: a.issueMethod === "CASH" ? cashName : a.issueMethod ? bank : "", amount: a.amountVnd });
    add({ ...base, key: a.id + "r", date: a.settledOn ?? "", in: true, kind: l("Tạm ứng nhân viên", "Staff advance"), what: `${l("Trả lại tạm ứng", "Advance returned")} · ${name}`, amount: a.refundedVnd });
    add({ ...base, key: a.id + "x", date: a.settledOn ?? "", in: false, kind: l("Tạm ứng nhân viên", "Staff advance"), what: `${l("Chi bù tạm ứng", "Advance topped up")} · ${name}`, amount: a.extraPaidVnd });
  }
  return { moves: out.sort((a, b) => b.date.localeCompare(a.date) || b.ref.localeCompare(a.ref)), ready: payments !== null };
}

export type MoveFilter = { dir?: string; from?: string; to?: string; account?: string; kind?: string; q?: string };
export const filterMoves = (rows: Move[], f: MoveFilter) =>
  rows
    .filter((m) => !f.dir || (f.dir === "in") === m.in)
    .filter((m) => (!f.from || m.date >= f.from) && (!f.to || (m.date && m.date <= f.to)))
    .filter((m) => (!f.account || m.account === f.account) && (!f.kind || m.kind === f.kind))
    .filter((m) => !f.q || [m.ref, m.what, m.kind, m.detail].join(" ").toLowerCase().includes(f.q.trim().toLowerCase()));
