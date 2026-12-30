import { leftOn, paidParts } from "@/lib/payrollBooks";
import Link from "next/link";
import { Paperclip } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { listExpenses, type ExpenseRow } from "@/lib/expenseQueries";
import { expenseFormData } from "@/lib/expenseOptions";
import { loadSheets } from "@/lib/sheetServer";
import { vnd } from "@/lib/finance";
import { fmtDate, todayIso } from "@/lib/format";
import { StatusPill } from "@/components/ExpenseTable";
import { ExpenseButton } from "@/components/ExpenseForm";

export const metadata = { title: "Chi phí của tôi" };

export default async function MyExpenses({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const u = await requireUser();
  const lang = await getLang();
  const vi = lang === "vi";
  const l = (a: string, b: string) => (vi ? a : b);
  const tab = (await searchParams).tab ?? "all";
  const [all, sheets, form, parts] = await Promise.all([listExpenses(u, { mineOnly: true }), loadSheets(), expenseFormData(u, lang), paidParts()]);
  // unfinished lines of the vendor table belong there
  const rows = all.filter((e) => !(e.status === "DRAFT" && e.paidBy === "SUPPLIER" && !e.amountVnd));
  const owed = (e: ExpenseRow) => e.paidBy === "EMPLOYEE" && e.employeeId === u.id;
  const unsent = (e: ExpenseRow) => e.status === "DRAFT" || e.status === "RETURNED";
  const paid = (e: ExpenseRow) => !!e.reimbursementId;
  const sum = (f: (e: ExpenseRow) => boolean) => rows.filter(f).reduce((s, e) => s + e.amountVnd, 0);
  const awaiting = rows.filter((e) => owed(e) && e.status === "APPROVED").reduce((n, e) => n + leftOn(e, parts), 0);
  const cards: [string, number][] = [
    [l("Chưa gửi", "Not sent"), sum(unsent)],
    [l("Chờ duyệt", "Pending approval"), sum((e) => e.status === "SUBMITTED")],
    [l("Chờ hoàn ứng", "Awaiting reimbursement"), awaiting],
    [l("Đã hoàn ứng", "Reimbursed"), sum((e) => owed(e) && e.status === "APPROVED") - awaiting],
  ];
  const tabs: [string, string, (e: ExpenseRow) => boolean][] = [
    ["all", l("Tất cả", "All"), () => true],
    ["draft", l("Nháp", "Drafts"), unsent],
    ["pending", l("Chờ duyệt", "Pending"), (e) => e.status === "SUBMITTED"],
    ["approved", l("Đã duyệt", "Approved"), (e) => e.status === "APPROVED" && !paid(e)],
    ["paid", l("Đã hoàn ứng", "Reimbursed"), paid],
  ];
  const shown = rows.filter((tabs.find((x) => x[0] === tab) ?? tabs[0])[2]);
  const returned = rows.filter((e) => e.status === "RETURNED");
  const year = todayIso().slice(0, 4);
  const day = (d: string) => (d.startsWith(year) ? fmtDate(d).slice(0, 5) : fmtDate(d));
  const refOf = (e: ExpenseRow) => {
    if (e.overhead) return l("Chi phí chung công ty", "Company overhead");
    if (e.lines.length > 1) return `${e.lines.length} ${l("công việc", "jobs")}`;
    return e.lines[0]?.serviceCode ?? e.lines[0]?.masterCode ?? "—";
  };
  return (
    <section className="card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="h1">{l("Chi phí của tôi", "My expenses")}</h1>
        <div className="flex flex-wrap gap-2">
          <Link className="btn !rounded-full px-4" href="/my-expenses/report">{l("Báo cáo tuần", "Weekly report")}</Link>
          {/* one receipt shared by several jobs, company overhead, supplier bills, USD */}
          <ExpenseButton lang={lang} data={form} label={sheets ? l("Chi phí chung / khác", "Shared / other") : undefined} className={sheets ? "btn !rounded-full px-4" : "btn-primary !rounded-full px-4"} />
          {sheets && (
            <Link className="btn-primary !rounded-full px-4" href="/my-expenses/new">
              + {l("Thêm chi phí", "Add expenses")}
            </Link>
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {cards.map(([k, v]) => (
          <div key={k} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <div className="muted">{k}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{vnd(v)}</div>
          </div>
        ))}
      </div>
      {rows.some((e) => unsent(e) && e.employeeId === u.id && e.paidBy !== "SUPPLIER") && (
        <p className="notice">{l("Chi phí chưa gửi đã nằm sẵn trong báo cáo tuần.", "Expenses not sent yet are already in your weekly report.")} <Link className="underline" href="/my-expenses/report">{l("Xem lại và gửi duyệt", "Review and submit")}</Link></p>
      )}
      {returned.length > 0 && (
        <div className="error">
          {l("Kế toán đã trả lại để sửa: ", "Returned by accounting for changes: ")}
          {returned.map((e, i) => (
            <span key={e.id}>
              {i > 0 && ", "}
              <Link className="underline" href={`/expenses/${e.id}`}>
                {e.ref}
              </Link>
              {e.statusNote && ` (${e.statusNote})`}
            </span>
          ))}
        </div>
      )}
      <nav className="flex gap-1 overflow-x-auto">
        {tabs.map(([k, name]) => (
          <Link key={k} href={k === "all" ? "/my-expenses" : `/my-expenses?tab=${k}`} scroll={false} aria-current={k === tab ? "page" : undefined} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${k === tab ? "bg-[#10263e] text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
            {name}
          </Link>
        ))}
      </nav>
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>{l("Ngày chi", "Date")}</th>
              <th>{l("Ref / Nội dung", "Ref / description")}</th>
              <th className="!text-right">{l("Số tiền", "Amount")}</th>
              <th>{l("Trạng thái", "Status")}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap tabular-nums">{day(e.expenseDate)}</td>
                <td>
                  <Link className="link font-medium" href={`/expenses/${e.id}`}>
                    {e.title}
                  </Link>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    {refOf(e)}
                    {e.files > 0 && (
                      <span className="flex items-center gap-0.5">
                        <Paperclip size={11} aria-label={l("chứng từ", "files")} />
                        {e.files}
                      </span>
                    )}
                  </div>
                </td>
                <td className="whitespace-nowrap text-right tabular-nums">{vnd(e.amountVnd)}</td>
                <td>{paid(e) ? <span className="pill whitespace-nowrap bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{l("Đã hoàn ứng", "Reimbursed")}</span> : <StatusPill status={e.status} vi={vi} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!shown.length && <p className="muted py-4 text-center">{rows.length ? l("Không có chi phí nào ở mục này.", "Nothing here.") : l("Bạn chưa nhập chi phí nào.", "You haven't entered any expenses yet.")}</p>}
    </section>
  );
}
