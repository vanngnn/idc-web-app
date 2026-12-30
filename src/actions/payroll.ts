"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, t, first } from "@/db";
import { audit } from "@/lib/audit";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { checkBooks, loadBooks } from "@/lib/books";
import { canApproveFinance } from "@/lib/financeServer";
import { getLang } from "@/lib/i18n-server";
import { isMonth, monthName } from "@/lib/payroll";
import { checkPayroll, loadPayrollBooks } from "@/lib/payrollBooks";
import { loadPeriod, postPayroll, type PayrollInput } from "@/lib/payrollServer";
import { Refused } from "@/lib/postPayment";
import { loadReports } from "@/lib/reportsMoney";
import { checkLedger, storeFiles } from "@/lib/vendorLedgerServer";
import { weekFrom } from "@/lib/weekReport";

type Result = { error?: string; id?: string };
type L = (a: string, b: string) => string;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Payroll is for accounting and admins only; managers who may look at the finance pages don't see it. */
async function payroll(fn: (u: CurrentUser, l: L, vi: boolean) => Promise<string | void>): Promise<Result> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    l: L = (a, b) => (vi ? a : b);
  if (!canApproveFinance(u)) return { error: l("Chỉ kế toán hoặc quản trị viên được thay đổi bảng lương", "Only accounting or an admin can change payroll") };
  if (!(await checkPayroll())) return { error: l("Cơ sở dữ liệu chưa có bảng lương", "The payroll tables haven't been added to this database yet") };
  await checkLedger();
  await checkBooks();
  await loadReports();
  try {
    const id = await db.transaction(() => fn(u, l, vi));
    revalidatePath("/", "layout");
    return { id: id || undefined };
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
}

/** Weeks, transfer dates and who is paid how much. */
export async function savePeriod(month: string, x: { weeks: string[]; payDates: string[]; people: { id: string; salary: number; bonus: number }[] }): Promise<Result> {
  return payroll(async (u, l, vi) => {
    if (!isMonth(month)) throw new Refused(l("Tháng không hợp lệ", "Invalid month"));
    const period = await loadPeriod(month),
      books = (await loadPayrollBooks())!;
    if (period.closedAt) throw new Refused(l("Kỳ lương đã chốt. Mở lại kỳ trước khi sửa.", "This payroll is closed. Reopen it before changing it."));
    const weeks = [...new Set((Array.isArray(x?.weeks) ? x.weeks : []).map(String))].sort(),
      payDates = [...new Set((Array.isArray(x?.payDates) ? x.payDates : []).map(String))].sort(),
      people = Array.isArray(x?.people) ? x.people : [];
    if (!weeks.length || weeks.length > 10 || weeks.some((w) => !weekFrom(w))) throw new Refused(l("Chọn ít nhất một tuần", "Choose at least one week"));
    const twice = weeks.find((w) => period.taken.has(w));
    if (twice) throw new Refused(l(`Tuần ${weekFrom(twice)!.no} đã tính trong ${monthName(period.taken.get(twice)!, true)}`, `Week ${weekFrom(twice)!.no} already belongs to ${monthName(period.taken.get(twice)!, false)}`));
    if (payDates.length > 6 || payDates.some((d) => !/^\d{4}-\d\d-\d\d$/.test(d) || Number.isNaN(Date.parse(d)))) throw new Refused(l("Ngày thanh toán không hợp lệ", "Invalid payment date"));
    const users = new Map((await db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)).map((y) => [y.id, y.n]));
    if (people.length > 500 || new Set(people.map((p) => p.id)).size !== people.length || people.some((p) => !users.has(p.id) || ![p.salary, p.bonus].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e10))) throw new Refused(l("Kiểm tra lại số tiền lương", "Check the salary amounts"));
    const gone = books.lines.filter((r) => r.month === month && !people.some((p) => p.id === r.employeeId)),
      paid = gone.find((r) => books.payments.some((p) => p.month === month && p.employeeId === r.employeeId && p.salaryVnd));
    if (paid) throw new Refused(l(`${users.get(paid.employeeId)} đã có thanh toán lương trong kỳ này nên không bỏ ra được`, `${users.get(paid.employeeId)} has already been paid salary this month and can't be taken off`));
    const values = { weeks: JSON.stringify(weeks), payDates: JSON.stringify(payDates) };
    await db.insert(t.payrollPeriods).values({ month, ...values }).onConflictDoUpdate({ target: t.payrollPeriods.month, set: values });
    if (gone.length) await db.delete(t.payrollLines).where(inArray(t.payrollLines.key, gone.map((r) => r.key)));
    const changed: string[] = gone.map((r) => `− ${users.get(r.employeeId)}`);
    for (const p of people) {
      const old = books.lines.find((r) => r.month === month && r.employeeId === p.id);
      if (old && old.salaryVnd === p.salary && old.bonusVnd === p.bonus) continue;
      const set = { salaryVnd: p.salary, bonusVnd: p.bonus, updatedById: u.id };
      await db.insert(t.payrollLines).values({ key: `${month}:${p.id}`, month, employeeId: p.id, ...set }).onConflictDoUpdate({ target: t.payrollLines.key, set });
      changed.push(users.get(p.id)!);
    }
    // names only: the log is read by people who don't see salaries
    await audit(u.id, "payroll.settings", "Payroll", [monthName(month, vi), `${l("tuần", "weeks")} ${weeks.map((w) => weekFrom(w)!.no).join(", ")}`, changed.length > 12 ? `${changed.length} ${l("nhân viên", "employees")}` : changed.join(", ")].filter(Boolean).join("; "), month);
  });
}

export async function closePeriod(month: string, closed: boolean): Promise<Result> {
  return payroll(async (u, l, vi) => {
    const done = isMonth(month) ? await db.update(t.payrollPeriods).set({ closedAt: closed ? new Date() : null, closedById: closed ? u.id : null }).where(eq(t.payrollPeriods.month, month)).returning({ m: t.payrollPeriods.month }) : [];
    if (!done.length) throw new Refused(l("Lưu thiết lập kỳ lương trước khi chốt", "Save the payroll settings before closing it"));
    await audit(u.id, closed ? "payroll.close" : "payroll.reopen", "Payroll", monthName(month, vi), month);
  });
}

export async function payEmployee(x: PayrollInput, docs?: FormData): Promise<Result> {
  if (!canApproveFinance(await requireUser())) return { error: "Permission denied" };
  const files = await storeFiles(docs);
  if (typeof files === "string") return { error: files };
  return payroll(async (u, l, vi) => {
    const id = await postPayroll(u, l, vi, { month: text(x?.month, 7), employeeId: text(x?.employeeId, 60), salary: Number(x?.salary), expense: Number(x?.expense), left: Number(x?.left), date: text(x?.date, 10), method: text(x?.method, 10), reference: text(x?.reference, 120), note: text(x?.note, 500), accountId: text(x?.accountId, 60) });
    if (files.length) await db.insert(t.ledgerFiles).values(files.map((f) => ({ ...f, owner: id, uploadedById: u.id })));
    return id;
  });
}

/** Takes a payment back: the salary and the expenses it covered are owed again. */
export async function removePayroll(id: string): Promise<Result> {
  return payroll(async (u, l, vi) => {
    const p = await first(db.select().from(t.payrollPayments).where(and(eq(t.payrollPayments.id, text(id, 60)), isNull(t.payrollPayments.deletedAt))));
    if (!p) throw new Refused(l("Khoản này đã được xóa", "This payment is already gone"));
    const parts = (await loadPayrollBooks())!.parts.filter((y) => y.paymentId === p.id),
      own = parts.length ? await db.select().from(t.expenses).where(inArray(t.expenses.id, parts.map((y) => y.expenseId))) : [],
      others = new Set((await db.select({ id: t.reimbursements.id }).from(t.reimbursements)).map((r) => r.id));
    const stuck = own.find((e) => e.reimbursementId && others.has(e.reimbursementId));
    if (stuck) throw new Refused(l(`Không xóa được: phần còn lại của ${stuck.ref} đã được hoàn ứng ở khoản khác`, `Can't be removed: the rest of ${stuck.ref} has been reimbursed separately`));
    await db.update(t.payrollPayments).set({ deletedAt: new Date() }).where(eq(t.payrollPayments.id, p.id));
    if (own.length) await db.update(t.expenses).set({ reimbursementId: null }).where(inArray(t.expenses.id, own.map((e) => e.id)));
    if (await loadBooks()) await db.delete(t.transactionDetails).where(eq(t.transactionDetails.key, p.id));
    if ((await loadReports())?.some((r) => r.batch === p.id)) await db.update(t.moneyReports).set({ status: "PENDING", batch: null, kind: null, reviewNote: null }).where(eq(t.moneyReports.batch, p.id));
    const who = await first(db.select({ n: t.users.fullName }).from(t.users).where(eq(t.users.id, p.employeeId)));
    await audit(u.id, "payroll.delete", "Payroll", `${who?.n}; ${monthName(p.month, vi)}; ${p.paidOn}`, p.id);
  });
}
