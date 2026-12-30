import Link from "next/link";
import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { vnd } from "@/lib/finance";
import { seesAllFinance } from "@/lib/financeServer";
import { getLang } from "@/lib/i18n-server";
import { advanceShortfall, staffBalances } from "@/lib/weekReportServer";
import { PayableTabs } from "@/components/reports/StaffReport";

export const metadata = { title: "Phải trả nhân viên" };

/** Every open balance, whatever the week. The weekly reports are the other tab. */
export default async function StaffPayable({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    { show } = await searchParams;
  const [{ rows: spent, paidThisMonth }, over] = await Promise.all([staffBalances(), advanceShortfall()]);
  // what someone spent above an advance is owed to them like any other expense they paid
  const rows = spent.map((r) => ({ ...r, over: over.get(r.id) ?? 0, due: r.due + (over.get(r.id) ?? 0) })),
    short = rows.reduce((n, r) => n + r.over, 0);
  const waiting = rows.filter((r) => r.waiting > 0),
    due = rows.filter((r) => r.due > 0),
    list = show === "waiting" ? waiting : show === "due" ? due : rows;
  const money = (n: number) => n.toLocaleString("vi-VN"),
    sum = (of: typeof rows, k: "waiting" | "due") => money(of.reduce((n, r) => n + r[k], 0));
  const num = "whitespace-nowrap text-right tabular-nums";
  return (
    <section className="card space-y-5">
      <div>
        <div className="muted">{l("Tài chính & Kế toán", "Finance & accounting")} / {l("Phải trả", "Accounts payable")}</div>
        <h1 className="h1 mt-1">{l("Phải trả nhân viên", "Owed to employees")}</h1>
      </div>
      <PayableTabs vi={vi} at="balances" />
      <div className="grid gap-3 sm:grid-cols-3">
        {([[l("Chờ duyệt", "Pending approval"), sum(rows, "waiting"), "text-orange-600 dark:text-orange-400"], [l("Còn phải trả", "Still owed"), sum(rows, "due"), ""], [l("Đã hoàn ứng tháng này", "Reimbursed this month"), money(paidThisMonth), "text-emerald-700 dark:text-emerald-400"]] as const).map(([k, v, tone]) => (
          <div key={k} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <div className="muted">{k}</div>
            <div className={`mt-1 text-2xl font-bold tabular-nums ${tone}`}>{v}</div>
            <div className="muted mt-2">VND</div>
          </div>
        ))}
      </div>
      {short > 0 && <p className="notice">{l(`Gồm ${vnd(short)} nhân viên đã chi vượt tạm ứng.`, `Includes ${vnd(short)} spent above advances.`)} <Link className="underline" href="/advances">{l("Mở Tạm ứng & Quyết toán", "Open advances")}</Link></p>}
      <div className="flex flex-wrap items-center gap-2">
        {([["", l("Tất cả", "All"), rows.length, "bg-slate-500/20"], ["waiting", l("Chờ duyệt", "Pending approval"), waiting.length, "bg-orange-500/20 text-orange-700 dark:text-orange-400"], ["due", l("Chờ hoàn ứng", "To reimburse"), due.length, "bg-blue-500/20 text-blue-700 dark:text-blue-400"]] as const).map(([k, name, n, tone]) => {
          const on = k === (show === "waiting" || show === "due" ? show : "");
          return <Link key={k} scroll={false} href={"/payable/staff" + (k && "?show=" + k)} aria-current={on ? "true" : undefined} className={on ? "btn-primary" : "btn"}>{name} <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${on ? "bg-white/20 dark:bg-black/10" : tone}`}>{n}</span></Link>;
        })}
        <a className="btn sm:ml-auto" href="/api/staff-report"><Download size={15} aria-hidden /> {l("Xuất Excel", "Export Excel")}</a>
      </div>
      <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th>{l("Nhân viên", "Employee")}</th><th className="!text-right">{l("Chờ duyệt", "Pending approval")}</th><th className="!text-right">{l("Còn phải trả", "Still owed")}</th></tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id}>
                <td><Link className="font-medium hover:underline" href={`/payable/staff/report?who=${r.id}&week=${r.week}`}>{r.name}</Link></td>
                <td className={num}>{money(r.waiting)}</td>
                <td className={num}>{money(r.due)}{r.over > 0 && <div className="text-xs text-slate-500">{l("vượt tạm ứng", "above advance")} {money(r.over)}</div>}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={3} className="muted !py-6 text-center">{l("Không có khoản nào", "Nothing here")}</td></tr>}
          </tbody>
          <tfoot><tr className="font-semibold"><td>{l("Tổng cộng", "Total")}</td><td className={num}>{sum(list, "waiting")}</td><td className={num}>{sum(list, "due")}</td></tr></tfoot>
        </table>
      </div>
    </section>
  );
}
