import Link from "next/link";
import { Paperclip } from "lucide-react";
import { db, t } from "@/db";
import { eq, inArray } from "drizzle-orm";
import type { CurrentUser } from "@/lib/auth";
import type { Lang } from "@/lib/i18n";
import type { Job } from "@/lib/portfolio";
import { financeAccess } from "@/lib/portfolio";
import { advanceBalance, jobFinance, seesAllFinance } from "@/lib/financeServer";
import { listExpenses } from "@/lib/expenseQueries";
import { expenseFormData } from "@/lib/expenseOptions";
import { ADVANCE_STATUS, vnd } from "@/lib/finance";
import { fmtDate } from "@/lib/format";
import { serviceName } from "@/lib/workspace";
import { ExpenseTable } from "./ExpenseTable";
import { ExpenseButton } from "./ExpenseForm";
import { Ledger } from "./Ledger";

/**
 * Tài chính tab of an AGY job or one of its services. The master shows every linked service
 * (or one, via the selector); a CC / DN / SPP page shows its own share only.
 */
export async function JobFinance({
  j,
  all,
  u,
  lang,
  sp,
}: {
  j: Job;
  all: Job[];
  u: CurrentUser;
  lang: Lang;
  sp: Record<string, string | undefined>;
}) {
  const vi = lang === "vi";
  const l = (a: string, b: string) => (vi ? a : b);
  const master = j.masterId ? all.find((x) => x.id === j.masterId) : j;
  if (!master) return null;
  const fin = (await jobFinance(master, all));
  const finance = seesAllFinance(u);

  // which part we are looking at
  const scope = j.masterId ? j.id : sp.svc && sp.svc !== "all" ? sp.svc : "all";
  const lines = scope === "all" ? fin.lines : fin.lines.filter((x) => x.key === scope);
  const totals =
    scope === "all"
      ? fin.total
      : lines.reduce(
          (s, x) => ({ ...s, revenue: s.revenue + x.revenue, expenses: s.expenses + x.expenses, pending: s.pending + x.pending, reimbursable: s.reimbursable + x.reimbursable }),
          { revenue: 0, expenses: 0, pending: 0, reimbursable: 0, advances: 0, profit: 0 },
        );
  const profit = totals.revenue - totals.expenses;
  const ids = scope === "all" ? [master.id, ...all.filter((x) => x.masterId === master.id).map((x) => x.id)] : [scope === "general" ? master.id : scope];

  const tabs = finance
    ? [
        ["overview", l("Tổng quan", "Overview")],
        ["expenses", l("Chi phí", "Expenses")],
        ["receipts", l("Chứng từ", "Receipts")],
        ["reimburse", l("Hoàn ứng", "Reimbursements")],
        ["advances", l("Tạm ứng", "Advances")],
        ...(financeAccess(u) ? [["invoices", l("Hóa đơn & thanh toán", "Invoices & payments")]] : []),
      ]
    : [["expenses", l("Chi phí của tôi cho hồ sơ này", "My expenses for this job")]];
  const ft = tabs.some(([k]) => k === sp.ft) ? sp.ft! : tabs[0][0];
  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ tab: "finance", ...(sp.svc ? { svc: sp.svc } : {}), ...(sp.ft ? { ft: sp.ft } : {}), ...patch });
    return "?" + p.toString();
  };

  // expenses charged to this scope ("general" = only the master's general line)
  const expRows = (await listExpenses(u, finance ? { jobIds: ids } : { mineOnly: true }))
    .filter((e) =>
      e.lines.some((x) =>
        scope === "all"
          ? x.masterId === master.id
          : scope === "general"
            ? x.masterId === master.id && !x.serviceJobId
            : x.serviceJobId === scope,
      ),
    )
    .filter((e) => finance || e.status !== "REJECTED");
  const shareLine = (x: { masterId: string; serviceJobId: string | null }) =>
    scope === "all" ? x.masterId === master.id : scope === "general" ? x.masterId === master.id && !x.serviceJobId : x.serviceJobId === scope;

  const card = (k: string, v: string, cls = "") => (
    <div className="card !p-4">
      <div className="text-sm text-slate-500">{k}</div>
      <div className={`mt-1 text-xl font-bold tabular-nums ${cls}`}>{v}</div>
    </div>
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!j.masterId && finance ? (
          <div className="flex flex-wrap gap-1">
            {[["all", l("Tất cả dịch vụ", "All linked services")] as const, ...fin.lines.map((x) => [x.key, x.service ? `${serviceName(x.service, lang)} · ${x.code}` : l("Chi phí chung", "General AGY cost")] as const)].map(([k, name]) => (
              <Link key={k} href={href({ svc: k })} className={scope === k ? "chip-active" : "chip"}>{name}</Link>
            ))}
          </div>
        ) : (
          <span className="muted">{j.masterId ? `${serviceName(j.service, lang)} · ${j.code} — ${l("phần chi phí của dịch vụ này", "this service's share")}` : ""}</span>
        )}
        <ExpenseButton lang={lang} data={(await expenseFormData(u, lang))} defaultTargets={[j.masterId ? `${master.id}:${j.id}` : scope !== "all" && scope !== "general" ? `${master.id}:${scope}` : master.id]} />
      </div>

      <nav className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-700">
        {tabs.map(([k, name]) => (
          <Link key={k} href={href({ ft: k })} className={`border-b-2 px-3 py-2 text-sm ${ft === k ? "border-sky-500 font-semibold text-sky-600" : "border-transparent text-slate-600 dark:text-slate-300"}`}>
            {name}
          </Link>
        ))}
      </nav>

      {ft === "overview" && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {card(l("Doanh thu", "Revenue"), vnd(totals.revenue))}
            {card(l("Tổng chi phí", "Total expenses"), vnd(totals.expenses))}
            {card(l("Lợi nhuận", "Profit"), vnd(profit), profit < 0 ? "text-red-600" : "text-emerald-700 dark:text-emerald-400")}
            {card(l("Chờ hoàn ứng nhân viên", "Pending reimbursements"), vnd(totals.reimbursable), "text-amber-700 dark:text-amber-400")}
          </div>
          {totals.pending > 0 && (
            <p className="notice">{l(`Còn ${vnd(totals.pending)} chi phí chờ duyệt — chưa tính vào tổng.`, `${vnd(totals.pending)} of expenses are pending approval and not yet counted.`)}</p>
          )}
          {scope === "all" && (
            <div className="card !p-0">
              <h3 className="section-title px-5 pt-4">{l("Phân tích theo dịch vụ", "Breakdown by service")}</h3>
              <table className="table">
                <thead>
                  <tr>
                    <th>{l("Dịch vụ", "Service")}</th>
                    <th className="text-right">{l("Doanh thu", "Revenue")}</th>
                    <th className="text-right">{l("Chi phí", "Expenses")}</th>
                    <th className="text-right">{l("Lợi nhuận", "Profit")}</th>
                    <th className="text-right">{l("Chờ duyệt", "Pending")}</th>
                  </tr>
                </thead>
                <tbody>
                  {fin.lines.map((x) => (
                    <tr key={x.key}>
                      <td>
                        <Link className="link" href={href({ svc: x.key, ft: "expenses" })}>
                          {x.service ? serviceName(x.service, lang) : l("Chi phí chung của AGY", "General AGY cost")}
                        </Link>
                        <div className="text-xs text-slate-500">{x.code}</div>
                      </td>
                      <td className="text-right tabular-nums">{x.service ? vnd(x.revenue) : "—"}</td>
                      <td className="text-right tabular-nums">{vnd(x.expenses)}</td>
                      <td className={`text-right font-semibold tabular-nums ${x.revenue - x.expenses < 0 ? "text-red-600" : ""}`}>{vnd(x.revenue - x.expenses)}</td>
                      <td className="text-right tabular-nums text-slate-500">{x.pending ? vnd(x.pending) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {ft === "expenses" && (
        <div className="card !p-0">
          <ExpenseTable rows={expRows} vi={vi} shareOf={shareLine} empty={l("Chưa có chi phí nào", "No expenses yet")} />
          {scope === "all" && expRows.some((e) => e.lines.length > 1) && (
            <p className="help px-5 pb-4">{l("Chi phí dùng chung cho nhiều hồ sơ hiển thị đầy đủ số tiền; mở chi phí để xem phần phân bổ.", "Shared expenses show their full amount; open one to see how it is split.")}</p>
          )}
        </div>
      )}

      {ft === "receipts" && (
        <div className="card space-y-1 text-sm">
          {await (async () => {
            const files = expRows.length
              ? (await db.select().from(t.expenseFiles).where(inArray(t.expenseFiles.expenseId, expRows.map((e) => e.id))))
              : [];
            if (!files.length) return <p className="muted py-6 text-center">{l("Chưa có biên lai nào", "No receipts yet")}</p>;
            return files.map((f) => {
              const e = expRows.find((x) => x.id === f.expenseId)!;
              return (
                <div key={f.id} className="flex items-center justify-between gap-2 border-b border-slate-100 py-2 last:border-0 dark:border-slate-800">
                  <a className="link flex items-center gap-1" href={`/api/receipts/${f.id}`} target="_blank" rel="noreferrer"><Paperclip size={13} /> {f.fileName}</a>
                  <span className="text-slate-500">
                    <Link className="link" href={`/expenses/${e.id}`}>{e.ref}</Link> · {e.title} · {vnd(e.amountVnd)}
                    {e.lines.length > 1 && ` · ${l("dùng chung", "shared")} ${e.lines.length}`}
                  </span>
                </div>
              );
            });
          })()}
        </div>
      )}

      {ft === "reimburse" && (
        <div className="card !p-0">
          <ExpenseTable
            rows={expRows.filter((e) => e.paidBy === "EMPLOYEE" && e.status === "APPROVED")}
            vi={vi}
            shareOf={shareLine}
            empty={l("Không có chi phí nhân viên tự trả nào", "No employee-paid expenses")}
          />
        </div>
      )}

      {ft === "advances" && (
        <div className="card space-y-2 text-sm">
          {await (async () => {
            const rows = (await db.select().from(t.advances).where(eq(t.advances.masterId, master.id)));
            const users = new Map((await db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)).map((x) => [x.id, x.n]));
            if (!rows.length) return <p className="muted py-6 text-center">{l("Chưa có tạm ứng cho hồ sơ này", "No advances for this job")}</p>;
            const balances = await Promise.all(rows.map((a) => advanceBalance(a)));
            return rows.map((a, i) => {
              const b = balances[i];
              const s = ADVANCE_STATUS[a.status];
              return (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 last:border-0 dark:border-slate-800">
                  <span>
                    <Link className="link font-semibold" href={`/advances/${a.id}`}>{a.ref}</Link> · {users.get(a.employeeId)} · {a.purpose}
                    {a.issuedOn && <span className="text-slate-500"> · {fmtDate(a.issuedOn)}</span>}
                  </span>
                  <span className="flex items-center gap-3 tabular-nums">
                    {vnd(a.amountVnd)} · {l("còn", "left")} {vnd(b.balance)}
                    <span className={`pill ${s[2]}`}>{vi ? s[0] : s[1]}</span>
                  </span>
                </div>
              );
            });
          })()}
          <p className="help">{l("Tạm ứng không tính vào chi phí hồ sơ; chỉ chi phí thực tế có biên lai mới được tính.", "Advances are not job costs; only the documented expenses paid from them are.")}</p>
        </div>
      )}

      {ft === "invoices" && financeAccess(u) && (
        <Ledger
          jobs={[master, ...all.filter((x) => x.masterId === master.id)]}
          rows={(await db.select().from(t.records)).filter((r) => r.jobId && ids.includes(r.jobId))}
          lang={lang}
          u={u}
          page="finance"
        />
      )}
    </section>
  );
}
