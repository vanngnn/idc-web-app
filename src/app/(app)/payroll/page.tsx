import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { vnd } from "@/lib/finance";
import { canApproveFinance } from "@/lib/financeServer";
import { fmtDate, todayIso } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { moveHref } from "@/lib/moveFilter";
import { isMonth, monthName, plain, stateOf, stepMonth, totals, weekChoices } from "@/lib/payroll";
import { loadPayrollBooks } from "@/lib/payrollBooks";
import { payrollMonth } from "@/lib/payrollServer";
import { loadSlips } from "@/lib/vendorLedgerServer";
import { PageTabs, good, num, owed } from "@/components/finance/kit";
import { PayrollTable } from "@/components/payroll/PayrollTable";
import { PeriodSettings } from "@/components/payroll/PeriodSettings";

export const metadata = { title: "Bảng lương" };

/** The month's payroll: a view of salaries, weekly reports, advances and payments together. */
export default async function Page({ searchParams }: { searchParams: Promise<{ month?: string; tab?: string }> }) {
  const u = await requireUser();
  if (!canApproveFinance(u)) redirect("/dashboard");
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    sp = await searchParams,
    month = isMonth(sp.month) ? sp.month : todayIso().slice(0, 7),
    tab = sp.tab === "history" || sp.tab === "report" ? sp.tab : "";
  const [{ period, rows, ready }, books, users, slips] = await Promise.all([payrollMonth(month, vi), loadPayrollBooks(), db.select({ id: t.users.id, n: t.users.fullName, active: t.users.active }).from(t.users), loadSlips()]);
  const s = totals(rows),
    count = (k: string) => rows.filter((r) => stateOf(r) === k).length,
    href = (m: string, k = tab) => "/payroll?month=" + m + (k && "&tab=" + k),
    people = (n: number) => l(`${n} nhân viên`, `${n} employees`),
    weekNos = period.weeks.map((w) => w.no).join(", ");
  const lineOf = (m: string, id: string) => books?.lines.find((x) => x.month === m && x.employeeId === id),
    last = stepMonth(month, -1);
  const card = (k: string, v: number, hint: string, tone = "") => <div key={k} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700"><div className="muted">{k}</div><div className={`mt-1 text-2xl font-bold tabular-nums ${tone}`}>{vnd(v)}</div><div className="muted mt-1">{hint}</div></div>;
  return (
    <section className="card space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div><div className="muted">{l("Quản lý nhân sự", "Team Management")} / {l("Bảng lương", "Payroll")}</div><h1 className="h1 mt-1">{l("Bảng lương", "Payroll")}</h1></div>
        <span className={`pill ${period.closedAt ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300"}`}>{period.closedAt ? l("Đã chốt", "Closed") : l("Chưa chốt", "Open")}</span>
      </div>
      {!ready && <p className="notice">{l("Cơ sở dữ liệu chưa có bảng lương nên chưa nhập lương hay ghi nhận thanh toán ở đây được. CTP và chi phí bên dưới vẫn đúng.", "The payroll tables haven't been added to this database, so salaries and payments can't be entered here yet. The CTP and expenses below are right.")}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-lg border border-slate-300 dark:border-slate-700">
          <Link className="p-2.5" href={href(stepMonth(month, -1))} aria-label={l("Tháng trước", "Previous month")}><ChevronLeft size={16} /></Link>
          <b className="px-1 font-medium">{monthName(month, vi)}</b>
          <Link className="p-2.5" href={href(stepMonth(month, 1))} aria-label={l("Tháng sau", "Next month")}><ChevronRight size={16} /></Link>
        </div>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          {ready && <PeriodSettings key={month + String(period.closedAt)} vi={vi} month={month} closed={!!period.closedAt} saved={period.saved} payDates={period.payDates}
            weeks={weekChoices(month, period.weeks).map((w) => ({ key: w.key, no: w.no, dates: `${fmtDate(w.start).slice(0, 5)} – ${fmtDate(w.end)}`, on: period.weeks.some((x) => x.key === w.key), taken: period.taken.has(w.key) ? monthName(period.taken.get(w.key)!, vi) : "" }))}
            people={users.filter((x) => x.active || lineOf(month, x.id)).map((x) => { const a = lineOf(month, x.id), b = lineOf(last, x.id); return { id: x.id, name: x.n, on: !!a, salary: a?.salaryVnd ?? 0, bonus: a?.bonusVnd ?? 0, before: b ? { salary: b.salaryVnd, bonus: b.bonusVnd } : null }; }).sort((a, b) => a.name.localeCompare(b.name, "vi"))} />}
          <a className="btn" href={"/api/payroll-export?month=" + month}><Download size={15} aria-hidden /> Excel</a>
        </div>
      </div>
      <PageTabs at={tab} items={[["", l("Tổng hợp", "Summary"), href(month, "")], ["history", l("Lịch sử thanh toán", "Payments"), href(month, "history")], ["report", l("Báo cáo", "Report"), href(month, "report")]]} />
      {tab === "" && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {card(l("Lương & thưởng", "Salary & bonus"), s.pay, l(`${rows.filter((r) => r.listed).length} nhân viên có dữ liệu lương`, `${rows.filter((r) => r.listed).length} employees with a salary`))}
            {card(l("CTP & chi phí", "CTP & expenses"), s.ctp + s.cost, period.weeks.length ? `${l("Tuần", "Weeks")} ${weekNos}` : l("Chưa chọn tuần", "No weeks chosen"))}
            {card(l("Còn phải trả", "Still to pay"), s.due, people(count("DUE")), owed.OUT)}
            {card(l("Cần quyết toán lại", "To settle"), s.back, people(count("BACK")), s.back ? owed.IN : "")}
          </div>
          <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
            <CalendarDays size={18} aria-hidden className="shrink-0" />
            <div><div className="font-semibold">{l("Kỳ chi phí: Tuần", "Expense weeks:")} {weekNos || "—"}</div><div className="muted">{l("Ngày chuyển khoản dự kiến:", "Planned transfers:")} {period.payDates.map((d) => fmtDate(d).slice(0, 5)).join(l(" và ", " and ")) || "—"}</div></div>
          </div>
          <PayrollTable vi={vi} rows={rows} month={month} />
        </>
      )}
      {tab === "history" && <History />}
      {tab === "report" && <Report />}
    </section>
  );

  function History() {
    const list = rows.flatMap((r) => r.history.map((x) => ({ r, x }))).sort((a, b) => b.x.date.localeCompare(a.x.date) || a.r.name.localeCompare(b.r.name, "vi")),
      sum = (f: (x: (typeof list)[number]["x"]) => number) => list.reduce((n, y) => n + f(y.x), 0);
    return (
      <div className="space-y-3">
        <div className="overflow-x-auto"><table className="table">
          <thead><tr><th>{l("Ngày / Mã GD", "Date / Code")}</th><th>{l("Nhân viên", "Employee")}</th><th>{l("Nội dung", "Description")}</th><th className="!text-right">{l("Lương & thưởng", "Salary & bonus")}</th><th className="!text-right">{l("CTP & chi phí", "CTP & expenses")}</th><th className="!text-right">{l("Số tiền", "Amount")}</th></tr></thead>
          <tbody>
            {list.map(({ r, x }) => (
              <tr key={r.id + x.id}>
                <td className="whitespace-nowrap">{fmtDate(x.date) || "—"}{x.move && <> · <Link className="link" href={moveHref({ key: x.move })}>{slips?.get(x.move) || l("Xem", "Open")}</Link></>}</td>
                <td><Link className="link font-medium" href={`/payroll/${r.id}?month=${month}`}>{r.name}</Link></td>
                <td>{x.move ? x.text || l("Thanh toán nhân viên", "Employee payment") : l("Cấn trừ lương và chi phí", "Salary set against expenses")}</td>
                <td className={num}>{plain(x.salary)}</td><td className={num}>{plain(x.expense)}</td><td className={`${num} font-medium`}>{x.amount.toLocaleString("vi-VN")}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={6} className="muted !py-6 text-center">{l("Chưa có thanh toán nào trong kỳ này", "No payments for this month yet")}</td></tr>}
          </tbody>
          {list.length > 0 && <tfoot><tr className="font-semibold"><td colSpan={3}>{l("Tổng", "Total")}</td><td className={num}>{plain(sum((x) => x.salary))}</td><td className={num}>{plain(sum((x) => x.expense))}</td><td className={num}>{plain(sum((x) => x.amount))}</td></tr></tfoot>}
        </table></div>
        <p className="muted">{l("Gồm cả các khoản hoàn ứng ghi ở nơi khác cho chi phí của kỳ này.", "Reimbursements recorded elsewhere for this month's expenses are included.")}</p>
      </div>
    );
  }

  async function Report() {
    const year = month.slice(0, 4),
      months = (await Promise.all(Array.from({ length: 12 }, async (_, i) => { const m = `${year}-${String(i + 1).padStart(2, "0")}`; return { m, x: await payrollMonth(m, vi) }; }))).filter(({ x }) => x.rows.length).map(({ m, x }) => ({ m, n: x.rows.length, closed: !!x.period.closedAt, s: totals(x.rows) })),
      cols = [["salary", l("Lương", "Salary")], ["bonus", l("Thưởng", "Bonus")], ["ctp", "CTP"], ["cost", l("Chi phí", "Expenses")], ["gross", l("Tổng được nhận", "Entitled to")], ["advance", l("Tạm ứng", "Advance")], ["paid", l("Đã thanh toán", "Paid")], ["left", l("Còn lại", "Left")]] as const;
    return (
      <div className="space-y-3">
        <h2 className="section-title">{l("Lương và chi phí nhân viên năm", "Salaries and staff expenses in")} {year}</h2>
        <div className="overflow-x-auto"><table className="table [&_td]:!px-2 [&_th]:!whitespace-normal [&_th]:!px-2 [&_th]:align-bottom">
          <thead><tr><th>{l("Tháng", "Month")}</th>{cols.map(([k, name]) => <th key={k} className="!text-right">{name}</th>)}</tr></thead>
          <tbody>
            {months.map((x) => <tr key={x.m}><td className="whitespace-nowrap"><Link className="link font-medium" href={href(x.m, "")}>{monthName(x.m, vi)}</Link><div className="text-xs text-slate-500">{people(x.n)} · {x.closed ? l("Đã chốt", "Closed") : l("Chưa chốt", "Open")}</div></td>{cols.map(([k]) => <td key={k} className={`${num} ${k === "left" && x.s.left < 0 ? owed.IN : k === "paid" ? good : ""}`}>{plain(x.s[k])}</td>)}</tr>)}
            {!months.length && <tr><td colSpan={9} className="muted !py-6 text-center">{l("Chưa có dữ liệu trong năm này", "Nothing in this year yet")}</td></tr>}
          </tbody>
          {months.length > 0 && <tfoot><tr className="font-semibold"><td>{l("Tổng", "Total")}</td>{cols.map(([k]) => <td key={k} className={num}>{plain(months.reduce((n, x) => n + x.s[k], 0))}</td>)}</tr></tfoot>}
        </table></div>
      </div>
    );
  }
}
