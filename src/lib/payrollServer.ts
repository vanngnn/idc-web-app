import "server-only";
import { cache } from "react";
import { and, eq, isNull } from "drizzle-orm";
import { db, t, one } from "@/db";
import { audit } from "./audit";
import type { CurrentUser } from "./auth";
import { usableAccount, saveDetails } from "./books";
import { cash } from "./accounts";
import { loadPayrollBooks, paidParts } from "./payrollBooks";
import { isMonth, monthName, usualDates, usualWeeks, type PayrollEntry, type PayrollReport, type PayrollRow } from "./payroll";
import { Refused } from "./postPayment";
import { numberPayment } from "./vendorLedgerServer";
import { SECTION_NAME, weekFrom, type Section, type Week } from "./weekReport";
import { handedIn } from "./weekReportServer";

export type Period = { month: string; weeks: Week[]; payDates: string[]; saved: boolean; closedAt: Date | null; /** week → other month that settles it */ taken: Map<string, string> };
const list = (json: string): string[] => { try { const x = JSON.parse(json); return Array.isArray(x) ? x.map(String) : []; } catch { return []; } };

export async function loadPeriod(month: string): Promise<Period> {
  const periods = (await loadPayrollBooks())?.periods ?? [],
    own = periods.find((p) => p.month === month),
    taken = new Map(periods.filter((p) => p.month !== month).flatMap((p) => list(p.weeks).map((w) => [w, p.month] as const)));
  return {
    month, taken, saved: !!own, closedAt: own?.closedAt ?? null,
    weeks: own ? list(own.weeks).map(weekFrom).filter((w): w is Week => !!w).sort((a, b) => a.key.localeCompare(b.key)) : usualWeeks(month).filter((w) => !taken.has(w.key)),
    payDates: own ? list(own.payDates) : usualDates(month),
  };
}

const load = cache(async () => {
  const [books, handed, advances, repaid] = await Promise.all([loadPayrollBooks(), handedIn(), db.select().from(t.advances), db.select().from(t.reimbursements)]);
  // an advance covers its expenses from the oldest on; what the company paid extra covers the next, the rest is owed
  const covered = new Map<string, { advance: number; extra: number; over: number }>();
  for (const a of advances) {
    const own = handed.expenses.filter((x) => x.e.advanceId === a.id && x.e.paidBy === "ADVANCE" && x.e.status === "APPROVED").sort((x, y) => x.e.expenseDate.localeCompare(y.e.expenseDate) || x.e.ref.localeCompare(y.e.ref));
    let [cash, extra] = [a.amountVnd, a.extraPaidVnd];
    for (const { e } of own) {
      const x = Math.min(cash, e.amountVnd),
        y = Math.min(extra, e.amountVnd - x);
      cash -= x;
      extra -= y;
      covered.set(e.id, { advance: x, extra: y, over: e.amountVnd - x - y });
    }
  }
  return { books, handed, advances, repaid: new Map(repaid.map((r) => [r.id, r])), covered };
});

/** The month put together: salaries from the payroll list, expenses from the weekly reports, payments from wherever they were recorded. */
export async function payrollMonth(month: string, vi: boolean): Promise<{ period: Period; rows: PayrollRow[]; ready: boolean }> {
  const l = (a: string, b: string) => (vi ? a : b);
  const [{ books, handed, advances, repaid, covered }, period] = await Promise.all([load(), loadPeriod(month)]);
  const keys = new Set(period.weeks.map((w) => w.key)),
    mine = Map.groupBy(handed.expenses.filter((x) => keys.has(x.week.key)), (x) => x.e.employeeId!),
    lines = new Map((books?.lines ?? []).filter((x) => x.month === month).map((x) => [x.employeeId, x])),
    payments = books?.payments ?? [],
    parts = Map.groupBy(books?.parts ?? [], (p) => p.expenseId);
  const rows = handed.users.flatMap((who): PayrollRow[] => {
    const line = lines.get(who.id),
      own = mine.get(who.id) ?? [],
      paidHere = payments.filter((p) => p.employeeId === who.id && p.month === month);
    if (!line && !own.length && !paidHere.length) return [];
    const history = new Map<string, PayrollEntry>();
    for (const p of paidHere) history.set(p.id, { id: p.id, kind: "PAYROLL", date: p.paidOn, text: p.note ?? "", salary: p.salaryVnd, expense: 0, amount: p.salaryVnd, move: p.salaryVnd + p.expenseVnd ? p.id : "" });
    const add = (id: string, n: number, make: () => PayrollEntry) => {
      if (!n) return;
      const x = history.get(id) ?? make();
      x.expense += n;
      x.amount += n;
      history.set(id, x);
    };
    let [ctp, cost, advance, over, waiting, owed, back] = [0, 0, 0, 0, 0, 0, 0];
    const reports = new Map<string, PayrollReport>();
    for (const x of own) {
      const { e } = x,
        r = reports.get(x.week.key) ?? { week: x.week, cost: 0, ctp: 0, waiting: 0, sections: [] };
      reports.set(x.week.key, r);
      r.sections.push(...x.sections.map((s) => (s === "OTHER" ? SECTION_NAME[s as Section][vi ? 0 : 1] : s)));
      if (e.status !== "APPROVED") {
        r.waiting += e.amountVnd;
        waiting += e.amountVnd;
        continue;
      }
      r.ctp += x.ctp;
      r.cost += e.amountVnd - x.ctp;
      ctp += x.ctp;
      cost += e.amountVnd - x.ctp;
      if (e.paidBy === "ADVANCE") {
        const c = covered.get(e.id) ?? { advance: e.amountVnd, extra: 0, over: 0 },
          a = advances.find((y) => y.id === e.advanceId);
        advance += c.advance;
        over += c.over;
        if (a) add(a.id + "x", c.extra, () => ({ id: a.id + "x", kind: "TOPUP", date: a.settledOn ?? "", text: `${l("Chi bù tạm ứng", "Advance topped up")} ${a.ref}`, salary: 0, expense: 0, amount: 0, move: a.id + "x" }));
        continue;
      }
      owed += e.amountVnd;
      const some = parts.get(e.id) ?? [];
      let got = 0;
      for (const p of some) {
        const pay = payments.find((y) => y.id === p.paymentId)!;
        got += p.amountVnd;
        add(p.paymentId, p.amountVnd, () => ({ id: pay.id, kind: "PAYROLL", date: pay.paidOn, text: pay.note ?? "", salary: 0, expense: 0, amount: 0, move: pay.id }));
      }
      const r2 = e.reimbursementId ? repaid.get(e.reimbursementId) : undefined;
      if (r2) {
        add(r2.id, e.amountVnd - got, () => ({ id: r2.id, kind: "REIMB", date: r2.paidOn, text: `${l("Hoàn ứng", "Reimbursement")} ${r2.ref}`, salary: 0, expense: 0, amount: 0, move: r2.id }));
        got = e.amountVnd;
      }
      back += got;
    }
    const salary = line?.salaryVnd ?? 0,
      bonus = line?.bonusVnd ?? 0,
      entries = [...history.values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
      paid = entries.reduce((n, x) => n + x.amount, 0),
      gross = salary + bonus + ctp + cost;
    const held = advances.filter((a) => a.employeeId === who.id && a.status === "ISSUED").reduce((n, a) => n + Math.max(0, a.amountVnd - a.refundedVnd - handed.expenses.filter((x) => x.e.advanceId === a.id && x.e.status === "APPROVED").reduce((m, x) => m + x.e.amountVnd, 0)), 0);
    return [{
      id: who.id, name: who.name, listed: !!line, salary, bonus, ctp, cost, gross, advance, paid, left: gross - advance - paid,
      salaryLeft: salary + bonus - paidHere.reduce((n, p) => n + p.salaryVnd, 0), expenseLeft: owed - back, over, held, waiting,
      reports: [...reports.values()].map((r) => ({ ...r, sections: [...new Set(r.sections)] })).sort((a, b) => a.week.key.localeCompare(b.week.key)),
      history: entries,
    }];
  });
  return { period, ready: books !== null, rows: rows.sort((a, b) => Number(b.listed) - Number(a.listed) || a.name.localeCompare(b.name, "vi")) };
}

export type PayrollInput = { month: string; employeeId: string; salary: number; expense: number; /** what the form showed as still owed */ left: number; date: string; method: string; reference: string; note: string; accountId: string };
/**
 * Records one payment to an employee: the salary part belongs to the month, the expense part repays that month's
 * expenses from the oldest on. Call `checkPayroll`, `checkLedger` and `checkBooks` before the transaction.
 */
export async function postPayroll(u: CurrentUser, l: (a: string, b: string) => string, vi: boolean, x: PayrollInput): Promise<string> {
  const { salary: S, expense: E } = x;
  if (!isMonth(x.month)) throw new Refused(l("Chọn kỳ lương", "Choose the payroll month"));
  if (![S, E].every((n) => Number.isSafeInteger(n) && Math.abs(n) <= 1e11) || E < 0 || (!S && !E)) throw new Refused(l("Nhập số tiền thanh toán", "Enter the amounts"));
  if (!/^\d{4}-\d\d-\d\d$/.test(x.date) || Number.isNaN(Date.parse(x.date))) throw new Refused(l("Chọn ngày thanh toán", "Choose the payment date"));
  const { period, rows, ready } = await payrollMonth(x.month, vi);
  if (!ready) throw new Refused(l("Cơ sở dữ liệu chưa có bảng lương", "The payroll tables haven't been added to this database yet"));
  const r = rows.find((y) => y.id === x.employeeId);
  if (!r) throw new Refused(l("Nhân viên này chưa có trong kỳ lương", "This employee isn't on this month's payroll"));
  if (r.left !== x.left) throw new Refused(l("Số dư vừa thay đổi. Tải lại trang rồi ghi nhận lại.", "The balance has just changed. Reload the page and record it again."));
  if (S && !r.listed) throw new Refused(l("Nhập lương của nhân viên này trong Thiết lập kỳ lương trước", "Enter this employee's salary in the payroll settings first"));
  if (E > r.expenseLeft) throw new Refused(l(`CTP & chi phí chỉ còn ${cash(r.expenseLeft, "VND")}`, `Only ${cash(r.expenseLeft, "VND")} of CTP and expenses is left`));
  if (S < 0 && -S > Math.max(0, -r.salaryLeft)) throw new Refused(l(`Lương đã trả dư ${cash(Math.max(0, -r.salaryLeft), "VND")}, không thu lại nhiều hơn số này`, `Only ${cash(Math.max(0, -r.salaryLeft), "VND")} of salary was overpaid`));
  const total = S + E,
    method = x.method === "CASH" ? ("CASH" as const) : ("BANK" as const),
    account = method === "BANK" && total ? await usableAccount(x.accountId, "VND") : null;
  if (account === undefined) throw new Refused(l("Chọn tài khoản VND", "Choose a VND account"));
  // a first payment fixes the weeks, so changing the usual ones later can't move it
  if (!period.saved) await db.insert(t.payrollPeriods).values({ month: x.month, weeks: JSON.stringify(period.weeks.map((w) => w.key)), payDates: JSON.stringify(period.payDates) }).onConflictDoNothing();
  const { id } = await one(db.insert(t.payrollPayments).values({ month: x.month, employeeId: x.employeeId, salaryVnd: S, expenseVnd: E, paidOn: x.date, method, reference: x.reference || null, note: x.note || null, createdById: u.id }).returning({ id: t.payrollPayments.id }));
  let rest = E;
  if (E) {
    const [{ handed }, parts] = [await load(), await paidParts()],
      keys = new Set(period.weeks.map((w) => w.key));
    const due = handed.expenses.filter((y) => keys.has(y.week.key) && y.e.employeeId === x.employeeId && y.e.paidBy === "EMPLOYEE" && y.e.status === "APPROVED" && !y.e.reimbursementId).map((y) => y.e).sort((a, b) => a.expenseDate.localeCompare(b.expenseDate) || a.ref.localeCompare(b.ref));
    for (const e of due) {
      const left = e.amountVnd - (parts.get(e.id) ?? 0),
        n = Math.min(rest, left);
      if (n <= 0) continue;
      await db.insert(t.expensePayments).values({ paymentId: id, expenseId: e.id, amountVnd: n });
      if (n === left) {
        const done = await db.update(t.expenses).set({ reimbursementId: id }).where(and(eq(t.expenses.id, e.id), isNull(t.expenses.reimbursementId), eq(t.expenses.status, "APPROVED"))).returning({ id: t.expenses.id });
        if (!done.length) throw new Refused(l("Chi phí vừa thay đổi. Tải lại trang.", "The expenses have just changed. Reload the page."));
      }
      rest -= n;
    }
    if (rest) throw new Refused(l("Chi phí vừa thay đổi. Tải lại trang.", "The expenses have just changed. Reload the page."));
  }
  const ref = total ? await numberPayment(id, x.date, "BL") : "";
  if (total) await saveDetails(id, { accountId: account?.id ?? null });
  // no amounts: the log is read by people who don't see salaries
  await audit(u.id, "payroll.pay", "Payroll", [ref, r.name, monthName(x.month, vi), x.date].filter(Boolean).join("; "), id);
  return id;
}
