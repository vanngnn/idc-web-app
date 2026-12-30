"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, one, t } from "@/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { vnd } from "@/lib/finance";
import { canApproveFinance, nextFinanceRef } from "@/lib/financeServer";
import { fmtDate, todayIso } from "@/lib/format";
import { getT } from "@/lib/i18n-server";
import { weekFrom, weekFull, weekName } from "@/lib/weekReport";
import { loadReportWeeks, reportWeek, thisWeek } from "@/lib/weekReportServer";
import { leftOn, paidParts } from "@/lib/payrollBooks";
import { decideExpense } from "./finance";

type Result = { ok?: boolean; error?: string };
const words = async () => {
  const vi = (await getT()).lang === "vi";
  return { vi, l: (a: string, b: string) => (vi ? a : b) };
};

/** The employee hands in one report: the unsent expenses that were on the page, all or none. */
export async function submitReport(weekKey: string, ids: string[]): Promise<Result> {
  const u = await requireUser(),
    { vi, l } = await words();
  const week = weekFrom(weekKey),
    now = thisWeek();
  if (!week || week.end > now.end || !Array.isArray(ids) || !ids.length || ids.length > 500) return { error: l("Không có chi phí nào để gửi", "Nothing to send") };
  const weeks = await loadReportWeeks();
  if (!weeks && week.key !== now.key) return { error: l("Chưa gửi được cho tuần trước: cơ sở dữ liệu chưa có bảng báo cáo tuần. Hãy gửi vào tuần này.", "Earlier weeks can't be sent yet: the weekly report table hasn't been added to this database. Send it this week instead.") };
  const out = await db.transaction(async (): Promise<Result> => {
    const rows = await db.select().from(t.expenses).where(inArray(t.expenses.id, ids.map(String)));
    if (rows.length !== new Set(ids).size || rows.some((e) => e.employeeId !== u.id || e.paidBy === "SUPPLIER" || !["DRAFT", "RETURNED"].includes(e.status) || e.expenseDate > week.end))
      return { error: l("Danh sách chi phí vừa thay đổi. Tải lại trang rồi gửi lại.", "The expenses have just changed. Reload the page and send again.") };
    for (const e of rows) {
      await db.update(t.expenses).set({ status: "SUBMITTED", submittedAt: new Date(), statusNote: null }).where(eq(t.expenses.id, e.id));
      if (weeks) await db.insert(t.expenseReports).values({ expenseId: e.id, week: week.key }).onConflictDoUpdate({ target: t.expenseReports.expenseId, set: { week: week.key } });
      await audit(u.id, "expense.submit", "Expense", [e.ref, vnd(e.amountVnd), weekFull(week, vi)].join("; "), e.id);
    }
    return { ok: true };
  });
  if (out.ok) revalidatePath("/", "layout");
  return out;
}

/** Approves the lines that were on the page; each is checked like a single approval. */
export async function approveReport(ids: string[]): Promise<Result> {
  await requireUser();
  const { l } = await words();
  if (!Array.isArray(ids) || !ids.length || ids.length > 500) return { error: l("Không có khoản nào chờ duyệt", "Nothing waiting for approval") };
  let done = 0;
  for (const id of new Set(ids.map(String))) if ((await decideExpense(id, "approve")).ok) done++;
  const missed = new Set(ids).size - done;
  return missed ? { error: l(`Đã duyệt ${done} khoản; ${missed} khoản không duyệt được. Tải lại trang để xem.`, `${done} approved; ${missed} couldn't be. Reload the page to see them.`) } : { ok: true };
}

/** Pays back one report: its approved lines the employee paid themselves. */
export async function payReport(p: { who: string; week: string; total: number; paidOn: string; method: string; reference: string }): Promise<Result> {
  const u = await requireUser(),
    { vi, l } = await words();
  if (!canApproveFinance(u)) return { error: l("Không có quyền", "Permission denied") };
  const week = weekFrom(p.week);
  if (!week) return { error: l("Tuần không hợp lệ", "Invalid week") };
  if (!/^\d{4}-\d\d-\d\d$/.test(p.paidOn) || Number.isNaN(Date.parse(p.paidOn)) || p.paidOn > todayIso()) return { error: l("Chọn ngày thanh toán, không sau hôm nay", "Choose the payment date, not after today") };
  const [weeks, parts] = [await loadReportWeeks(), await paidParts()];
  const out = await db.transaction(async (): Promise<Result> => {
    const due = (await db.select().from(t.expenses).where(and(eq(t.expenses.employeeId, String(p.who)), eq(t.expenses.paidBy, "EMPLOYEE"), eq(t.expenses.status, "APPROVED"), isNull(t.expenses.reimbursementId)))).filter((e) => reportWeek(e, weeks) === week.key);
    const total = due.reduce((n, e) => n + leftOn(e, parts), 0);
    if (!due.length) return { error: l("Báo cáo này không còn khoản nào cần hoàn ứng", "Nothing left to reimburse in this report") };
    if (total !== p.total) return { error: l("Số tiền vừa thay đổi. Tải lại trang rồi ghi nhận lại.", "The amount has just changed. Reload the page and record it again.") };
    const ref = await nextFinanceRef("RMB");
    const r = await one(db.insert(t.reimbursements).values({ ref, batch: null, employeeId: p.who, amountVnd: total, paidOn: p.paidOn, method: p.method === "CASH" ? "CASH" : "BANK", reference: String(p.reference ?? "").trim().slice(0, 200) || null, note: weekName(week, vi), createdById: u.id }).returning({ id: t.reimbursements.id }));
    await db.update(t.expenses).set({ reimbursementId: r.id }).where(inArray(t.expenses.id, due.map((e) => e.id)));
    await audit(u.id, "reimbursement.pay", "Reimbursement", `${ref}; ${vnd(total)}; ${fmtDate(p.paidOn)}; ${due.map((e) => e.ref).join(", ")}`, r.id);
    return { ok: true };
  });
  if (out.ok) revalidatePath("/", "layout");
  return out;
}
