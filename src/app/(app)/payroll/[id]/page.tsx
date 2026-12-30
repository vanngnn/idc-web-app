import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { requireUser } from "@/lib/auth";
import { vnd } from "@/lib/finance";
import { canApproveFinance } from "@/lib/financeServer";
import { fmtDate, todayIso } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { moveHref } from "@/lib/moveFilter";
import { PAYROLL_STATE, isMonth, monthName, stateOf, stepMonth } from "@/lib/payroll";
import { payrollMonth } from "@/lib/payrollServer";
import { loadSlips } from "@/lib/vendorLedgerServer";
import { RemoveLedger } from "@/components/payable/EntryForm";
import { good, num, owed } from "@/components/finance/look";

export const metadata = { title: "Bảng lương nhân viên" };

/** One employee's month: what they are entitled to, the reports behind it, and every transfer. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ month?: string }> }) {
  const u = await requireUser();
  if (!canApproveFinance(u)) redirect("/dashboard");
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    { id } = await params,
    asked = (await searchParams).month,
    month = isMonth(asked) ? asked : todayIso().slice(0, 7);
  const [{ period, rows, ready }, who, slips] = await Promise.all([payrollMonth(month, vi), first(db.select({ n: t.users.fullName }).from(t.users).where(eq(t.users.id, id))), loadSlips()]);
  if (!who) notFound();
  const r = rows.find((x) => x.id === id) ?? { id, name: who.n, listed: false, salary: 0, bonus: 0, ctp: 0, cost: 0, gross: 0, advance: 0, paid: 0, left: 0, salaryLeft: 0, expenseLeft: 0, over: 0, held: 0, waiting: 0, reports: [], history: [] },
    state = PAYROLL_STATE[stateOf(r)],
    back = r.left < 0,
    href = (m: string) => `/payroll/${id}?month=${m}`,
    // spending above an advance is settled with the advance, not here
    payable = ready && (r.expenseLeft > 0 || r.salaryLeft !== 0);
  const leftName = back ? l("Cần quyết toán lại", "To settle") : l("Còn phải trả", "Still to pay");
  const row = (k: string, v: number, hint = "") => <div className="row border-b border-slate-100 py-3 dark:border-slate-800"><dt>{k}{hint && <span className="block text-xs text-slate-500">{hint}</span>}</dt><dd className="tabular-nums">{vnd(v)}</dd></div>;
  return (
    <section className="card mx-auto max-w-4xl space-y-6">
      <div className="muted"><Link className="link" href={"/payroll?month=" + month}>{l("Bảng lương", "Payroll")}</Link> / {monthName(month, vi)} / {r.name}</div>
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-sky-100 font-semibold text-sky-800 dark:bg-sky-950 dark:text-sky-300">{r.name.split(/\s+/).slice(-2).map((x) => x[0]).join("").toUpperCase()}</span>
        <div className="min-w-0"><h1 className="h1">{r.name}</h1><div className="muted flex items-center gap-1"><Link className="p-1" href={href(stepMonth(month, -1))} aria-label={l("Tháng trước", "Previous month")}><ChevronLeft size={14} /></Link>{monthName(month, vi)}<Link className="p-1" href={href(stepMonth(month, 1))} aria-label={l("Tháng sau", "Next month")}><ChevronRight size={14} /></Link></div></div>
        <span className={`pill sm:ml-auto ${state[2]}`}>{state[vi ? 0 : 1]}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {([[l("Tổng được nhận", "Entitled to"), r.gross, ""], [l("Đã thanh toán", "Paid"), r.paid, good], [leftName, Math.abs(r.left), back ? owed.IN : r.left ? owed.OUT : ""]] as const).map(([k, v, tone]) => <div key={k} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700"><div className="muted">{k}</div><div className={`mt-1 text-2xl font-bold tabular-nums ${tone}`}>{vnd(v)}</div></div>)}
      </div>

      <div>
        <h2 className="section-title">{l("Chi tiết khoản được nhận", "What they are entitled to")}</h2>
        <dl>
          {row(l("Lương & thưởng", "Salary & bonus"), r.salary + r.bonus, r.bonus ? `${l("Lương", "Salary")} ${vnd(r.salary)} · ${l("Thưởng", "Bonus")} ${vnd(r.bonus)}` : r.listed ? "" : l("Chưa nhập trong Thiết lập kỳ lương", "Not entered in the payroll settings"))}
          {row("CTP", r.ctp)}
          {row(l("Chi phí nghiệp vụ", "Work expenses"), r.cost)}
          <div className="row py-3 text-lg font-bold"><dt>{l("Tổng được nhận", "Entitled to")}</dt><dd className="tabular-nums">{vnd(r.gross)}</dd></div>
          {r.advance > 0 && row(l("Tạm ứng đã quyết toán", "Advance settled"), -r.advance, l("Chi phí đã được chi bằng tiền tạm ứng", "Costs already covered by an advance"))}
        </dl>
        <div className="mt-3 space-y-2">
          {r.over > 0 && <p className="notice">{l(`Trong đó ${vnd(r.over)} là chi vượt tạm ứng, thanh toán ở`, `${vnd(r.over)} of this was spent above an advance and is paid under`)} <Link className="underline" href="/advances">{l("Tạm ứng & Quyết toán", "Advances & settlement")}</Link>.</p>}
          {r.held > 0 && <p className="muted">{l(`Đang giữ ${vnd(r.held)} tạm ứng chưa quyết toán, chưa trừ vào kỳ này.`, `Holding ${vnd(r.held)} of advances not settled yet; not taken off here.`)}</p>}
          {r.waiting > 0 && <p className="muted">{l(`Còn ${vnd(r.waiting)} chi phí chờ duyệt, chưa tính vào kỳ này.`, `${vnd(r.waiting)} of expenses still pending approval aren't counted yet.`)}</p>}
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="section-title">{l("Báo cáo chi phí", "Expense reports")}</h2>
        {!r.reports.length && <p className="muted">{period.weeks.length ? l(`Không có báo cáo trong tuần ${period.weeks.map((w) => w.no).join(", ")}`, `No reports in weeks ${period.weeks.map((w) => w.no).join(", ")}`) : l("Chưa chọn tuần chi phí cho kỳ này", "No expense weeks chosen for this month")}</p>}
        {r.reports.map((x) => {
          const total = x.cost + x.ctp;
          return (
            <Link key={x.week.key} href={`/payable/staff/report?who=${id}&week=${x.week.key}`} className="block rounded-xl border border-slate-200 p-4 hover:border-slate-400 dark:border-slate-700 dark:hover:border-slate-500">
              <div className="flex items-start justify-between gap-3"><div><div className="font-semibold">{l("Tuần", "Week")} {x.week.no}</div><div className="muted">{fmtDate(x.week.start).slice(0, 5)} – {fmtDate(x.week.end)}{x.sections.length > 0 && " · " + x.sections.join(", ")}</div></div><div className="text-right font-semibold tabular-nums">{vnd(total)}</div></div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                {total > 0 && <span className="pill bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{l("Đã duyệt", "Approved")}</span>}
                {x.waiting > 0 && <span className="pill bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">{l("Chờ duyệt", "Pending")} {vnd(x.waiting)}</span>}
                {total > 0 && <span className="muted">{l("Chi phí", "Expenses")}: {vnd(x.cost)} · CTP: {vnd(x.ctp)}</span>}
              </div>
            </Link>
          );
        })}
      </div>

      <div className="space-y-3">
        <h2 className="section-title">{l("Lịch sử thanh toán", "Payments")}</h2>
        <div className="overflow-x-auto"><table className="table">
          <thead><tr><th>{l("Ngày", "Date")}</th><th>{l("Nội dung", "Description")}</th><th className="!text-right">{l("Số tiền", "Amount")}</th></tr></thead>
          <tbody>
            {r.history.map((x, i) => {
              const nth = r.history.slice(0, i + 1).filter((y) => y.move && y.amount > 0).length;
              const title = !x.move ? l("Cấn trừ lương và chi phí", "Salary set against expenses") : x.amount < 0 ? l("Nhân viên hoàn trả", "Returned by the employee") : `${l("Thanh toán lần", "Payment")} ${nth}`;
              return (
                <tr key={x.id}>
                  <td className="whitespace-nowrap">{fmtDate(x.date) || "—"}</td>
                  <td>{x.move ? <Link className="link font-medium" href={moveHref({ key: x.move })}>{title}</Link> : <span className="font-medium">{title}</span>}<div className="text-xs text-slate-500">{[x.move && slips?.get(x.move), x.text, x.salary && x.expense ? `${l("Lương", "Salary")} ${vnd(x.salary)}, ${l("chi phí", "expenses")} ${vnd(x.expense)}` : ""].filter(Boolean).join(" · ")}</div>{!x.move && x.kind === "PAYROLL" && <RemoveLedger vi={vi} kind="payroll" id={x.id} what={l("lần cấn trừ này", "this offset")} back={href(month)} />}</td>
                  <td className={`${num} font-medium`}>{vnd(x.amount)}</td>
                </tr>
              );
            })}
            {!r.history.length && <tr><td colSpan={3} className="muted !py-6 text-center">{l("Chưa có thanh toán", "No payments yet")}</td></tr>}
          </tbody>
          {r.history.length > 0 && <tfoot><tr className="font-semibold"><td colSpan={2}>{l("Tổng đã thanh toán", "Total paid")}</td><td className={num}>{vnd(r.paid)}</td></tr></tfoot>}
        </table></div>
      </div>

      <div className="row rounded-xl bg-slate-50 p-4 dark:bg-slate-950"><span className="font-medium">{back ? l("Đã trả nhiều hơn số được nhận", "Paid more than due") : l("Số dư còn phải thanh toán", "Balance still to pay")}</span><b className={`text-xl tabular-nums ${back ? owed.IN : r.left ? owed.OUT : good}`}>{vnd(Math.abs(r.left))}</b></div>
      {payable && <div className="flex justify-end"><Link className="btn-primary" href={`/payroll/${id}/pay?month=${month}`}><Plus size={15} aria-hidden /> {l("Ghi nhận thanh toán", "Record a payment")}</Link></div>}
    </section>
  );
}
